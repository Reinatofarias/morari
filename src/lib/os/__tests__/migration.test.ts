// Testa a migração do OS num Postgres real (PGlite, em memória).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const MIGRATION = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261210090000_create_os_schema.sql'),
  'utf8',
);

let db: PGlite;

async function book(starts: string, ends: string, key: string | null, opts: { fresh?: boolean; source?: string } = {}) {
  const res = await db.query<{ id: string; status: string }>(
    `select id, status from public.os_book_session($1::timestamptz, $2::timestamptz, $3, $4, 'sessao', null, 'Teste', '+5569999999999', 'agendada', null, $5)`,
    [starts, ends, key, opts.source ?? 'os', opts.fresh ?? false],
  );
  return res.rows[0];
}

async function bookError(starts: string, ends: string, key: string | null, opts: { fresh?: boolean } = {}) {
  try {
    await book(starts, ends, key, opts);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    -- agenda antiga (stub com as colunas usadas pela função)
    create table public.appointments (
      id uuid primary key default gen_random_uuid(),
      date date not null, start_time time not null, end_time time not null,
      status text not null default 'confirmado'
    );
  `);
  await db.exec(MIGRATION);
  // A migração precisa poder rodar de novo sem erro
  await db.exec(MIGRATION);
});

describe('migração do OS', () => {
  it('cria a configuração padrão e a jornada', async () => {
    const s = await db.query<{ timezone: string; secretary_mode: string }>('select timezone, secretary_mode from os_settings');
    expect(s.rows[0]).toEqual({ timezone: 'America/Porto_Velho', secretary_mode: 'assistido' });
    const h = await db.query<{ n: number }>('select count(*)::int as n from os_work_hours');
    expect(h.rows[0].n).toBe(10);
  });

  it('reserva e impede sobreposição', async () => {
    const first = await book('2027-01-11 13:00+00', '2027-01-11 13:50+00', 'a1');
    expect(first.status).toBe('agendada');
    expect(await bookError('2027-01-11 13:30+00', '2027-01-11 14:20+00', 'a2')).toMatch(/horario_ocupado/);
    // encostado não conflita
    const next = await book('2027-01-11 13:50+00', '2027-01-11 14:40+00', 'a3');
    expect(next.status).toBe('agendada');
  });

  it('é idempotente pela chave', async () => {
    const again = await book('2027-01-11 13:00+00', '2027-01-11 13:50+00', 'a1');
    const count = await db.query<{ n: number }>("select count(*)::int as n from os_sessions where idempotency_key = 'a1'");
    expect(count.rows[0].n).toBe(1);
    expect(again.status).toBe('agendada');
  });

  it('respeita bloqueios do OS e ocupados do Google', async () => {
    await db.exec(`insert into os_blocks (starts_at, ends_at, reason) values ('2027-01-12 12:00+00', '2027-01-12 16:00+00', 'consulta')`);
    expect(await bookError('2027-01-12 13:00+00', '2027-01-12 13:50+00', 'b1')).toMatch(/horario_bloqueado/);
    await db.exec(`insert into os_calendar_busy (calendar_id, google_event_id, starts_at, ends_at)
                   values ('primary', 'ev1', '2027-01-13 12:00+00', '2027-01-13 13:00+00')`);
    expect(await bookError('2027-01-13 12:30+00', '2027-01-13 13:20+00', 'b2')).toMatch(/horario_ocupado_google/);
  });

  it('respeita a agenda antiga', async () => {
    await db.exec(`insert into appointments (date, start_time, end_time) values ('2027-01-14', '10:00', '11:00')`);
    // 10:00 em Brasília = 13:00 UTC
    expect(await bookError('2027-01-14 13:15+00', '2027-01-14 14:05+00', 'c1')).toMatch(/horario_ocupado/);
  });

  it('suspende reservas do link público sem sincronização recente', async () => {
    expect(await bookError('2027-01-15 13:00+00', '2027-01-15 13:50+00', 'd1', { fresh: true })).toMatch(/agenda_desatualizada/);
    await db.exec(`insert into os_calendar_sync (calendar_id, last_synced_at) values ('primary', now() - interval '1 hour')`);
    expect(await bookError('2027-01-15 13:00+00', '2027-01-15 13:50+00', 'd1', { fresh: true })).toMatch(/agenda_desatualizada/);
    await db.exec(`update os_calendar_sync set last_synced_at = now()`);
    const ok = await book('2027-01-15 13:00+00', '2027-01-15 13:50+00', 'd1', { fresh: true });
    expect(ok.status).toBe('agendada');
  });

  it('libera o horário de sessão cancelada', async () => {
    await db.exec(`update os_sessions set status = 'cancelada' where idempotency_key = 'a3'`);
    const ok = await book('2027-01-11 14:00+00', '2027-01-11 14:30+00', 'e1');
    expect(ok.status).toBe('agendada');
  });

  it('permite uma cobrança válida por paciente e mês', async () => {
    const p = await db.query<{ id: string }>(`insert into os_patients (name) values ('Paciente') returning id`);
    const id = p.rows[0].id;
    await db.query(`insert into os_invoices (patient_id, competence, total_cents, breakdown) values ($1, '2027-01-01', 1000, '{}')`, [id]);
    await expect(
      db.query(`insert into os_invoices (patient_id, competence, total_cents, breakdown) values ($1, '2027-01-01', 1000, '{}')`, [id]),
    ).rejects.toThrow();
    await db.query(`update os_invoices set status = 'cancelada' where patient_id = $1`, [id]);
    await db.query(`insert into os_invoices (patient_id, competence, total_cents, breakdown) values ($1, '2027-01-01', 1200, '{}')`, [id]);
  });

  it('fase 1: aceita frequência mensal (migração roda duas vezes)', async () => {
    const phase1 = readFileSync(join(process.cwd(), 'supabase/migrations/20261214170000_os_phase1.sql'), 'utf8');
    await db.exec(phase1);
    await db.exec(phase1);
    const p = await db.query<{ id: string }>(`insert into os_patients (name) values ('Mensal') returning id`);
    await db.query(`insert into os_care_plans (patient_id, frequency) values ($1, 'mensal')`, [p.rows[0].id]);
    await expect(db.query(`insert into os_care_plans (patient_id, frequency, active) values ($1, 'anual', false)`, [p.rows[0].id])).rejects.toThrow();
  });

  it('fase 6: cria a central de inovação com status válidos', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261214180000_os_innovation.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const r = await db.query<{ status: string }>(`insert into os_innovations (name, category) values ('Asaas', 'Financeiro') returning status`);
    expect(r.rows[0].status).toBe('recebido');
    await expect(db.query(`insert into os_innovations (name, status) values ('X', 'talvez')`)).rejects.toThrow();
    await expect(db.query(`insert into os_innovations (name) values ('  ')`)).rejects.toThrow();
  });

  it('agenda: guarda link do Meet e título dos eventos do Google (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261214190000_os_busy_meet.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await db.query(
      `insert into os_calendar_busy (calendar_id, google_event_id, starts_at, ends_at, meet_url, title)
       values ('c', 'meet-1', '2027-01-04T13:00:00Z', '2027-01-04T14:00:00Z', 'https://meet.google.com/abc-defg-hij', 'Sessão')`,
    );
    const r = await db.query<{ meet_url: string }>(`select meet_url from os_calendar_busy where google_event_id = 'meet-1'`);
    expect(r.rows[0].meet_url).toContain('meet.google.com');
  });

  it('fase 2: pacote, vencida e dados do Asaas (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261215090000_os_asaas.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const p = await db.query<{ id: string }>(`insert into os_patients (name, cpf_cnpj) values ('Pacote', '12345678901') returning id`);
    const id = p.rows[0].id;
    await db.query(`insert into os_prices (patient_id, billing_mode, amount_cents, sessions_included, valid_from) values ($1, 'pacote', 100000, 4, '2027-01-01')`, [id]);
    await expect(
      db.query(`insert into os_prices (patient_id, billing_mode, amount_cents, valid_from) values ($1, 'pacote', 100000, '2027-02-01')`, [id]),
    ).rejects.toThrow();
    await db.query(
      `insert into os_invoices (patient_id, competence, total_cents, breakdown, status, asaas_payment_id, billing_mode) values ($1, '2027-01-01', 100000, '{}', 'vencida', 'pay_1', 'pacote')`,
      [id],
    );
    await expect(
      db.query(`insert into os_invoices (patient_id, competence, total_cents, breakdown, asaas_payment_id) values ($1, '2027-02-01', 1, '{}', 'pay_1')`, [id]),
    ).rejects.toThrow();
  });

  it('fase 2b: registro de eventos do Asaas e nota fiscal (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261215100000_os_asaas_events.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await db.query(`insert into os_asaas_events (event_id, event, kind, summary) values ('evt_1', 'TRANSFER_DONE', 'transferencia', 'ok')`);
    await expect(db.query(`insert into os_asaas_events (event_id, event, kind, summary) values ('evt_1', 'TRANSFER_DONE', 'transferencia', 'ok')`)).rejects.toThrow();
    await expect(db.query(`insert into os_asaas_events (event_id, event, kind, summary) values ('evt_2', 'X', 'nada', 'ok')`)).rejects.toThrow();
    await db.query(`update os_invoices set nf_status = 'AUTHORIZED', nf_pdf_url = 'https://x' where asaas_payment_id = 'pay_1'`);
  });

  it('fase 4: prontuário cifrado, consentimentos e registro de acessos só de inclusão (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261215120000_os_clinical.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const p = await db.query<{ id: string }>(`insert into os_patients (name) values ('Paciente Teste') returning id`);
    const pid = p.rows[0].id;
    await db.query(`insert into os_clinical_consents (patient_id, kind, granted) values ($1, 'processamento_ia', true)`, [pid]);
    await expect(db.query(`insert into os_clinical_consents (patient_id, kind, granted) values ($1, 'marketing', true)`, [pid])).rejects.toThrow();
    const r = await db.query<{ keep_until: string; status: string }>(
      `insert into os_clinical_records (patient_id, kind, content_enc) values ($1, 'nota', 'v1:a:b:c') returning keep_until::text, status`,
      [pid],
    );
    expect(r.rows[0].status).toBe('rascunho');
    expect(Number(r.rows[0].keep_until.slice(0, 4)) - new Date().getFullYear()).toBe(5);
    await expect(db.query(`insert into os_clinical_records (patient_id, kind, content_enc, status) values ($1, 'nota', 'x', 'aprovado')`, [pid])).rejects.toThrow();
    // Paciente com prontuário não pode ser apagado em cascata
    await expect(db.query(`delete from os_patients where id = $1`, [pid])).rejects.toThrow();
    await db.query(`insert into os_clinical_access (patient_id, action) values ($1, 'ver_prontuario')`, [pid]);
    await expect(db.query(`update os_clinical_access set action = 'x'`)).rejects.toThrow();
    await expect(db.query(`delete from os_clinical_access`)).rejects.toThrow();
    await db.query(`insert into os_content_ideas (format, title) values ('reels', 'Ansiedade no trabalho')`);
    await expect(db.query(`insert into os_content_ideas (format, title) values ('tiktok', 'x')`)).rejects.toThrow();
  });
  it('notificações: inscrições por aparelho com tópicos padrão e registro anti-repetição (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261215140000_os_push.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const r = await db.query<{ topics: string[] }>(`insert into os_push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/1', 'k', 'a') returning topics`);
    expect(r.rows[0].topics).toContain('sessoes');
    await expect(db.query(`insert into os_push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/1', 'k', 'a')`)).rejects.toThrow();
    await db.query(`insert into os_push_log (key) values ('sessao:1')`);
    await expect(db.query(`insert into os_push_log (key) values ('sessao:1')`)).rejects.toThrow();
  });
  it('agentes: 4 agentes desligados, colunas novas e opções do assistente (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261215160000_os_agents.sql'), 'utf8');
    await db.exec(sql);
    await db.query(`update os_agents set instructions = 'editado' where slug = 'secretaria'`);
    await db.exec(sql);
    const r = await db.query<{ slug: string; enabled: boolean; instructions: string }>(`select slug, enabled, instructions from os_agents order by slug`);
    expect(r.rows.map((x) => x.slug)).toEqual(['assistente', 'prospeccao', 'recepcao', 'secretaria']);
    expect(r.rows.every((x) => !x.enabled)).toBe(true);
    expect(r.rows.find((x) => x.slug === 'secretaria')?.instructions).toBe('editado'); // não sobrescreve
    await expect(db.query(`update os_agents set mode = 'turbo' where slug = 'secretaria'`)).rejects.toThrow();
    await expect(db.query(`update os_agents set api_key_env = 'DATABASE_URL' where slug = 'secretaria'`)).rejects.toThrow();
    await db.query(`update os_settings set assistant_daily_summary_at = '07:00' where id = 1`);
    await expect(db.query(`update os_settings set assistant_daily_summary_at = '7h' where id = 1`)).rejects.toThrow();
    const c = await db.query<{ tags: string[]; pinned: boolean }>(`insert into os_conversations (channel, external_id) values ('whatsapp', '+5500000000001') returning tags, pinned`);
    expect(c.rows[0]).toEqual({ tags: [], pinned: false });
  });
  it('instagram: conta única, regras, comentários e campos novos do lead (roda duas vezes)', async () => {
    const crm = readFileSync(join(process.cwd(), 'supabase/migrations/20261007150000_create_crm_schema.sql'), 'utf8');
    await db.exec(`do $$ begin create role service_role; exception when duplicate_object then null; end $$;`);
    await db.exec(crm);
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261215180000_os_instagram.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await db.query(`insert into os_instagram_account (ig_user_id, token_enc) values ('1', 'x')`);
    await expect(db.query(`insert into os_instagram_account (id, ig_user_id, token_enc) values (2, '2', 'y')`)).rejects.toThrow();
    const r = await db.query<{ id: string }>(`insert into os_ig_rules (name, keywords, dm_text) values ('Guia', '{guia}', 'Oi! Aqui está o link.') returning id`);
    await expect(db.query(`insert into os_ig_rules (name, dm_text) values ('Vazia', '')`)).rejects.toThrow();
    await db.query(`insert into os_ig_comments (comment_id, rule_id, status) values ('c1', $1, 'respondido')`, [r.rows[0].id]);
    await expect(db.query(`insert into os_ig_comments (comment_id, status) values ('c1', 'respondido')`)).rejects.toThrow();
    await expect(db.query(`insert into os_ig_comments (comment_id, status) values ('c2', 'outro')`)).rejects.toThrow();
    await db.query(`insert into crm_leads (name, linkedin_url, instagram) values ('Lead', 'https://linkedin.com/in/x', 'fulano')`);
  });
  it('crm v2: temperatura, chance, versões, Criador e follow-up único por conversa (roda duas vezes)', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261216100000_os_crm_v2.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    const l = await db.query<{ temperature: string; probability: number | null }>(`insert into crm_leads (name) values ('Temp') returning temperature, probability`);
    expect(l.rows[0]).toEqual({ temperature: 'novo', probability: null });
    await expect(db.query(`update crm_leads set temperature = 'morno' where name = 'Temp'`)).rejects.toThrow();
    await expect(db.query(`update crm_leads set probability = 120 where name = 'Temp'`)).rejects.toThrow();
    await db.query(`update crm_leads set temperature = 'decidido', probability = 80 where name = 'Temp'`);
    await db.query(`insert into os_agent_versions (agent_slug, instructions, knowledge, source) values ('secretaria', 'a', 'b', 'manual')`);
    await expect(db.query(`insert into os_agent_versions (agent_slug, instructions, knowledge, source) values ('secretaria', 'a', 'b', 'outro')`)).rejects.toThrow();
    await db.query(`insert into os_agent_builder (agent_slug, role, content) values ('secretaria', 'usuario', 'mais acolhedora')`);
    const a = await db.query<{ followup_enabled: boolean; followup_hours: number[] }>(`select followup_enabled, followup_hours from os_agents where slug = 'secretaria'`);
    expect(a.rows[0]).toEqual({ followup_enabled: false, followup_hours: [24, 72, 168] });
    const c = await db.query<{ id: string }>(`insert into os_conversations (channel, external_id) values ('whatsapp', '+5500000000077') returning id`);
    const cid = c.rows[0].id;
    await db.query(`insert into os_followups (conversation_id, agent_slug, due_at, step, origin) values ($1, 'secretaria', now(), 0, 'automatico')`, [cid]);
    await expect(db.query(`insert into os_followups (conversation_id, agent_slug, due_at, step, origin) values ($1, 'secretaria', now(), 1, 'automatico')`, [cid])).rejects.toThrow();
    await db.query(`update os_followups set status = 'enviado' where conversation_id = $1`, [cid]);
    await db.query(`insert into os_followups (conversation_id, agent_slug, due_at, step, origin) values ($1, 'secretaria', now(), 1, 'agente')`, [cid]);
    await expect(db.query(`insert into os_followups (conversation_id, agent_slug, due_at, step, origin, status) values ($1, 'secretaria', now(), 1, 'robo', 'enviado')`, [cid])).rejects.toThrow();
  });
});
