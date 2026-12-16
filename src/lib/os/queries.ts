// Leituras para as telas do OS. Toda função exige login.
import { getDb, loadSettings, loadWorkHours, type OsSettings } from './db';
import { computeInvoice, type PriceRule, type SessionForBilling } from './finance';
import { assertOsSession } from './server';
import { addDaysToKey, dateKeyInZone, wallTimeToUtc } from './time';

export type SessionView = {
  id: string;
  patientId: string | null;
  name: string;
  kind: string;
  modality: string;
  status: string;
  startsAt: string;
  endsAt: string;
  needsReschedule: boolean;
  meetUrl: string | null;
  source: string;
  /** Sessão cancelada porque foi remarcada para outro horário. */
  rescheduled?: boolean;
  legacy?: boolean;
};

type SessionRowJoined = {
  id: string;
  patient_id: string | null;
  contact_name: string | null;
  kind: string;
  modality: string;
  status: string;
  starts_at: string;
  ends_at: string;
  needs_reschedule: boolean;
  meet_url: string | null;
  source: string;
  cancel_reason: string | null;
  os_patients: { name: string } | { name: string }[] | null;
};

const SESSION_SELECT =
  'id, patient_id, contact_name, kind, modality, status, starts_at, ends_at, needs_reschedule, meet_url, source, cancel_reason, os_patients(name)';

function toView(r: SessionRowJoined): SessionView {
  const p = Array.isArray(r.os_patients) ? r.os_patients[0] : r.os_patients;
  return {
    id: r.id,
    patientId: r.patient_id,
    name: p?.name ?? r.contact_name ?? 'Sem nome',
    kind: r.kind,
    modality: r.modality,
    status: r.status,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    needsReschedule: r.needs_reschedule,
    meetUrl: r.meet_url,
    source: r.source,
    rescheduled: r.status === 'cancelada' && r.cancel_reason === 'remarcada',
  };
}

export async function getSettingsSafe(): Promise<OsSettings | null> {
  await assertOsSession();
  try {
    return await loadSettings();
  } catch {
    return null;
  }
}

/** Sessões (do OS e da agenda antiga) entre dois instantes. */
export async function sessionsBetween(from: Date, to: Date, opts: { includeCancelled?: boolean } = {}): Promise<SessionView[]> {
  await assertOsSession();
  const db = getDb();
  let q = db.from('os_sessions').select(SESSION_SELECT).gte('starts_at', from.toISOString()).lt('starts_at', to.toISOString()).order('starts_at');
  if (!opts.includeCancelled) q = q.neq('status', 'cancelada');
  const [{ data }, legacy] = await Promise.all([
    q,
    db
      .from('appointments')
      .select('id, date, start_time, end_time, name, kind, status')
      .gte('date', addDaysToKey(from.toISOString().slice(0, 10), -1))
      .lte('date', addDaysToKey(to.toISOString().slice(0, 10), 1))
      .neq('status', 'cancelado'),
  ]);
  const views = ((data ?? []) as SessionRowJoined[]).map(toView);
  for (const a of legacy.data ?? []) {
    const start = wallTimeToUtc(a.date, String(a.start_time).slice(0, 5), 'America/Sao_Paulo');
    const end = wallTimeToUtc(a.date, String(a.end_time).slice(0, 5), 'America/Sao_Paulo');
    if (start < from || start >= to) continue;
    views.push({
      id: `legacy:${a.id}`,
      patientId: null,
      name: a.name,
      kind: a.kind ?? 'Atendimento',
      modality: 'online',
      status: a.status === 'concluido' ? 'realizada' : 'agendada',
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      needsReschedule: false,
      meetUrl: null,
      source: 'agenda_antiga',
      legacy: true,
    });
  }
  return views.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export async function getSession(id: string) {
  await assertOsSession();
  const { data } = await getDb().from('os_sessions').select(`${SESSION_SELECT}, replaces_session_id, google_event_id, contact_whatsapp, created_at`).eq('id', id).maybeSingle();
  return data ? { ...toView(data as SessionRowJoined), raw: data } : null;
}

export async function blocksBetween(from: Date, to: Date) {
  await assertOsSession();
  const { data } = await getDb()
    .from('os_blocks')
    .select('id, starts_at, ends_at, reason, source')
    .lt('starts_at', to.toISOString())
    .gt('ends_at', from.toISOString())
    .order('starts_at');
  return data ?? [];
}

/** Ocupados no Google que não são sessões do OS. */
export async function googleBusyBetween(from: Date, to: Date) {
  await assertOsSession();
  const query = (cols: string) =>
    getDb()
      .from('os_calendar_busy')
      .select(cols)
      .is('os_session_id', null)
      .lt('starts_at', to.toISOString())
      .gt('ends_at', from.toISOString());
  type Busy = { google_event_id: string; starts_at: string; ends_at: string; meet_url?: string | null; title?: string | null };
  const full = await query('google_event_id, starts_at, ends_at, meet_url, title');
  if (!full.error) return (full.data ?? []) as unknown as Busy[];
  const basic = await query('google_event_id, starts_at, ends_at');
  return (basic.data ?? []) as unknown as Busy[];
}

export async function syncStatus() {
  await assertOsSession();
  const { data } = await getDb().from('os_calendar_sync').select('*');
  return data ?? [];
}

export async function openTasks(limit = 50) {
  await assertOsSession();
  const { data } = await getDb()
    .from('os_tasks')
    .select('id, kind, priority, title, detail, patient_id, session_id, conversation_id, message_id, payload, created_at')
    .eq('status', 'aberta')
    .order('priority', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(limit);
  return data ?? [];
}

export type ConversationItem = {
  id: string;
  channel: string;
  external_id: string;
  display_name: string | null;
  patient_id: string | null;
  lead_id: string | null;
  needs_reply: boolean;
  unread_count: number;
  secretary_enabled: boolean;
  last_message_at: string | null;
  last_inbound_at: string | null;
  agent_slug: string | null;
  human_until: string | null;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  avatar_url: string | null;
  last_preview: string | null;
};

const CONV_BASE = 'id, channel, external_id, display_name, patient_id, lead_id, needs_reply, unread_count, secretary_enabled, last_message_at, last_inbound_at';
const CONV_EXTRA = ', agent_slug, human_until, tags, pinned, archived, avatar_url, last_preview';

/** Conversas (com os campos novos quando o SQL dos agentes já rodou). */
export async function conversationsList(): Promise<ConversationItem[]> {
  await assertOsSession();
  const db = getDb();
  const full = await db.from('os_conversations').select(CONV_BASE + CONV_EXTRA).order('last_message_at', { ascending: false, nullsFirst: false }).limit(200);
  if (!full.error) return (full.data ?? []) as unknown as ConversationItem[];
  const { data } = await db.from('os_conversations').select(CONV_BASE).order('last_message_at', { ascending: false, nullsFirst: false }).limit(200);
  return ((data ?? []) as unknown as ConversationItem[]).map((c) => ({
    ...c,
    agent_slug: null,
    human_until: null,
    tags: [],
    pinned: false,
    archived: false,
    avatar_url: null,
    last_preview: null,
  }));
}

export type MessageItem = {
  id: string;
  direction: 'in' | 'out';
  author: string;
  body: string;
  media_type: string | null;
  status: string;
  error: string | null;
  created_at: string;
  agent_slug: string | null;
};

export async function conversationMessages(conversationId: string): Promise<MessageItem[]> {
  await assertOsSession();
  const db = getDb();
  const cols = 'id, direction, author, body, media_type, status, error, created_at';
  const full = await db.from('os_messages').select(cols + ', agent_slug').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(300);
  const rows = full.error
    ? ((await db.from('os_messages').select(cols).eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(300)).data ?? []).map((m) => ({
        ...m,
        agent_slug: null,
      }))
    : (full.data ?? []);
  return (rows as unknown as MessageItem[]).reverse();
}

export type PatientListItem = {
  id: string;
  name: string;
  whatsapp: string | null;
  status: string;
  modality: string;
  frequency: string | null;
  nextSession: string | null;
  doneThisMonth: number;
};

export async function patientsList(settings: OsSettings): Promise<PatientListItem[]> {
  await assertOsSession();
  const db = getDb();
  const now = new Date();
  const monthStart = wallTimeToUtc(`${dateKeyInZone(now, settings.timezone).slice(0, 7)}-01`, '00:00', settings.timezone);
  const [{ data: patients }, { data: plans }, { data: upcoming }, { data: done }] = await Promise.all([
    db.from('os_patients').select('id, name, whatsapp, status, modality').order('name'),
    db.from('os_care_plans').select('patient_id, frequency').eq('active', true),
    db.from('os_sessions').select('patient_id, starts_at').in('status', ['agendada', 'confirmada']).gte('starts_at', now.toISOString()).order('starts_at'),
    db.from('os_sessions').select('patient_id').eq('status', 'realizada').gte('starts_at', monthStart.toISOString()),
  ]);
  return (patients ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    whatsapp: p.whatsapp,
    status: p.status,
    modality: p.modality,
    frequency: plans?.find((pl) => pl.patient_id === p.id)?.frequency ?? null,
    nextSession: upcoming?.find((u) => u.patient_id === p.id)?.starts_at ?? null,
    doneThisMonth: (done ?? []).filter((d) => d.patient_id === p.id).length,
  }));
}

export async function patientDetail(id: string) {
  await assertOsSession();
  const db = getDb();
  const [{ data: patient }, { data: plan }, { data: prices }, { data: sessions }, { data: invoices }] = await Promise.all([
    db.from('os_patients').select('*').eq('id', id).maybeSingle(),
    db.from('os_care_plans').select('*').eq('patient_id', id).eq('active', true).maybeSingle(),
    db.from('os_prices').select('*').eq('patient_id', id).order('valid_from', { ascending: false }),
    db.from('os_sessions').select(SESSION_SELECT).eq('patient_id', id).order('starts_at', { ascending: false }).limit(500),
    db.from('os_invoices').select('*').eq('patient_id', id).order('competence', { ascending: false }),
  ]);
  if (!patient) return null;
  return {
    patient,
    plan,
    prices: prices ?? [],
    sessions: ((sessions ?? []) as SessionRowJoined[]).map(toView),
    invoices: invoices ?? [],
  };
}

export function toPriceRules(rows: Record<string, unknown>[]): PriceRule[] {
  return rows.map((r) => ({
    billingMode: r.billing_mode as 'avulso' | 'assinatura' | 'pacote',
    amountCents: r.amount_cents as number,
    sessionsIncluded: (r.sessions_included as number | null) ?? null,
    extraSessionCents: (r.extra_session_cents as number | null) ?? null,
    chargeNoShow: !!r.charge_no_show,
    validFrom: r.valid_from as string,
    validTo: (r.valid_to as string | null) ?? null,
  }));
}

/** Prévia do fechamento de um mês para todos os pacientes ativos. */
export async function financeMonth(competence: string, settings: OsSettings) {
  await assertOsSession();
  const db = getDb();
  const tz = settings.timezone;
  const from = wallTimeToUtc(competence, '00:00', tz);
  const nextMonth = addDaysToKey(competence, 32).slice(0, 8) + '01';
  const to = wallTimeToUtc(nextMonth, '00:00', tz);
  const [{ data: patients }, { data: prices }, { data: sessions }, { data: invoices }, { data: past }] = await Promise.all([
    db.from('os_patients').select('*').neq('status', 'encerrado').order('name'),
    db.from('os_prices').select('*'),
    db.from('os_sessions').select('id, patient_id, starts_at, status').gte('starts_at', from.toISOString()).lt('starts_at', to.toISOString()),
    db.from('os_invoices').select('*').eq('competence', competence),
    // Histórico só para o saldo de pacotes
    db.from('os_sessions').select('id, patient_id, starts_at, status').lt('starts_at', from.toISOString()).in('status', ['realizada', 'falta']),
  ]);
  const todayKey = dateKeyInZone(new Date(), tz);
  return (patients ?? []).map((p) => {
    const mine: SessionForBilling[] = (sessions ?? [])
      .filter((s) => s.patient_id === p.id)
      .map((s) => ({ id: s.id, dateKey: dateKeyInZone(new Date(s.starts_at), tz), status: s.status }));
    const rules = toPriceRules((prices ?? []).filter((r) => r.patient_id === p.id));
    const history: SessionForBilling[] = rules.some((r) => r.billingMode === 'pacote')
      ? (past ?? [])
          .filter((s) => s.patient_id === p.id)
          .map((s) => ({ id: s.id, dateKey: dateKeyInZone(new Date(s.starts_at), tz), status: s.status }))
      : [];
    const preview = computeInvoice(competence, mine, rules, todayKey, history);
    const invoice = (invoices ?? []).find((i) => i.patient_id === p.id && i.status !== 'cancelada') ?? null;
    return { patient: p, preview, invoice };
  });
}

export async function leadsBoard() {
  await assertOsSession();
  const db = getDb();
  const LEAD_BASE = 'id, name, phone, email, source, stage_id, value, next_action, next_action_at, last_contact_at, created_at';
  const [stagesFull, leadsFull, { data: outreach }] = await Promise.all([
    db.from('crm_stages').select('id, name, position, color, kind, probability').order('position'),
    db.from('crm_leads').select(`${LEAD_BASE}, temperature, probability`).order('updated_at', { ascending: false }).limit(1000),
    db.from('os_outreach').select('id, lead_id, script_key, channel, sender, sent_at, replied_at, meeting_booked_at').order('sent_at', { ascending: false }).limit(2000),
  ]);
  // Antes do SQL crm-v2 as colunas novas não existem: cai para a consulta antiga.
  const ready = !stagesFull.error && !leadsFull.error;
  type Stage = { id: string; name: string; position: number; color: string; kind: string; probability: number | null };
  type Lead = {
    id: string; name: string; phone: string | null; email: string | null; source: string | null; stage_id: string | null; value: number | null;
    next_action: string | null; next_action_at: string | null; last_contact_at: string | null; created_at: string; temperature: string; probability: number | null;
  };
  let stages = (stagesFull.data ?? []) as Stage[];
  let leads = (leadsFull.data ?? []) as Lead[];
  if (!ready) {
    const [{ data: s2 }, { data: l2 }] = await Promise.all([
      db.from('crm_stages').select('id, name, position, color, kind').order('position'),
      db.from('crm_leads').select(LEAD_BASE).order('updated_at', { ascending: false }).limit(1000),
    ]);
    stages = (s2 ?? []).map((s) => ({ ...s, probability: null })) as Stage[];
    leads = (l2 ?? []).map((l) => ({ ...l, temperature: 'novo', probability: null })) as Lead[];
  }
  return { stages, leads, outreach: outreach ?? [], ready };
}

export async function workHoursSafe() {
  await assertOsSession();
  try {
    return await loadWorkHours();
  } catch {
    return [];
  }
}

export async function patientOptions() {
  await assertOsSession();
  const { data } = await getDb().from('os_patients').select('id, name').neq('status', 'encerrado').order('name');
  return data ?? [];
}

export type Innovation = {
  id: string;
  name: string;
  category: string | null;
  link: string | null;
  description: string | null;
  problem: string | null;
  estimated_cost: string | null;
  integrations: string | null;
  complexity: 'baixa' | 'media' | 'alta' | null;
  status: 'recebido' | 'em_analise' | 'em_teste' | 'aprovado' | 'reprovado' | 'implementado';
  technical_opinion: string | null;
  final_decision: string | null;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Central de Inovação. Devolve null se a tabela ainda não existe (migração não aplicada). */
export async function innovationsList(): Promise<Innovation[] | null> {
  await assertOsSession();
  const { data, error } = await getDb().from('os_innovations').select('*').order('updated_at', { ascending: false }).limit(500);
  if (error) return null;
  return (data ?? []) as Innovation[];
}

/** Últimos avisos do Asaas (cobranças, notas fiscais, transferências, contas, antecipações). */
export async function recentAsaasEvents(limit = 12) {
  await assertOsSession();
  const { data, error } = await getDb()
    .from('os_asaas_events')
    .select('id, event, kind, summary, alert, received_at, invoice_id')
    .order('received_at', { ascending: false })
    .limit(limit);
  return error ? [] : (data ?? []);
}
