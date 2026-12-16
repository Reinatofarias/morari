import 'server-only';
// Follow-up dos agentes: retoma conversas em que a pessoa parou de responder.
// * Automático: o cron agenda a próxima retomada conforme os intervalos do agente.
// * Dinâmico: o próprio agente agenda (ferramenta agendar_retorno) quando a pessoa pede.
// * Respondeu, arquivou ou a equipe assumiu: a retomada é cancelada.
// * No modo assistido a retomada vira rascunho para aprovar; nada sai sozinho.
import { listAgents, writeFollowup, type Agent, type AgentConversation } from './agents';
import { createTask, getDb, loadSettings } from './db';
import { timeInZone } from './time';

const HOUR = 3600000;

export function followupWindowOpen(agent: Pick<Agent, 'followup_from' | 'followup_to'>, now: Date, tz: string): boolean {
  const t = timeInZone(now, tz);
  const from = agent.followup_from || '09:00';
  const to = agent.followup_to || '19:00';
  return from <= to ? t >= from && t <= to : t >= from || t <= to;
}

type ConvRow = AgentConversation & {
  agent_slug: string | null;
  last_message_at: string | null;
  last_inbound_at: string | null;
  needs_reply: boolean | null;
  archived: boolean | null;
};

/** Pura: quando deve sair a próxima retomada (ou null). */
export function nextFollowupDue(
  conv: Pick<ConvRow, 'last_message_at' | 'last_inbound_at' | 'needs_reply' | 'archived' | 'human_until'>,
  hours: number[],
  previous: { status: string; created_at: string; done_at: string | null }[],
  now: Date,
): { due: Date; step: number } | null {
  if (conv.archived || conv.needs_reply || !conv.last_message_at) return null;
  if (conv.human_until && new Date(conv.human_until) > now) return null;
  const lastIn = conv.last_inbound_at ? new Date(conv.last_inbound_at).getTime() : 0;
  if (lastIn >= new Date(conv.last_message_at).getTime()) return null; // a última fala é da pessoa
  if (previous.some((f) => f.status === 'agendado')) return null;
  const since = previous.filter((f) => ['enviado', 'rascunho', 'falhou'].includes(f.status) && new Date(f.created_at).getTime() > lastIn);
  const step = since.length;
  if (step >= hours.length) return null;
  const base = Math.max(new Date(conv.last_message_at).getTime(), ...since.map((f) => (f.done_at ? new Date(f.done_at).getTime() : 0)));
  return { due: new Date(base + hours[step] * HOUR), step };
}

/** Cron: agenda as próximas retomadas automáticas. */
export async function planFollowups(now = new Date()): Promise<number> {
  const agents = (await listAgents())?.filter((a) => a.enabled && a.followup_enabled && a.role !== 'assistente') ?? [];
  if (!agents.length) return 0;
  const db = getDb();
  const { data: convs, error } = await db
    .from('os_conversations')
    .select('id, agent_slug, last_message_at, last_inbound_at, needs_reply, archived, human_until')
    .in(
      'agent_slug',
      agents.map((a) => a.slug),
    )
    .eq('archived', false)
    .order('last_message_at', { ascending: false })
    .limit(300);
  if (error || !convs?.length) return 0;
  const { data: fus } = await db
    .from('os_followups')
    .select('conversation_id, status, created_at, done_at')
    .in(
      'conversation_id',
      convs.map((c) => c.id),
    );
  let created = 0;
  for (const c of convs) {
    const agent = agents.find((a) => a.slug === c.agent_slug)!;
    const hours = (agent.followup_hours ?? [24, 72, 168]).filter((h) => h > 0);
    const next = nextFollowupDue(c as ConvRow, hours, (fus ?? []).filter((f) => f.conversation_id === c.id), now);
    if (!next) continue;
    const { error: e } = await db
      .from('os_followups')
      .insert({ conversation_id: c.id, agent_slug: agent.slug, due_at: next.due.toISOString(), step: next.step, origin: 'automatico' });
    if (!e) created++;
  }
  return created;
}

async function close(id: string, status: 'enviado' | 'rascunho' | 'cancelado' | 'falhou', result: string) {
  await getDb().from('os_followups').update({ status, result: result.slice(0, 300), done_at: new Date().toISOString() }).eq('id', id);
}

/** Cron: envia (ou deixa como rascunho) as retomadas que venceram. */
export async function runDueFollowups(now = new Date()) {
  const db = getDb();
  const { data: due, error } = await db
    .from('os_followups')
    .select('id, conversation_id, agent_slug, step, reason, created_at')
    .eq('status', 'agendado')
    .lte('due_at', now.toISOString())
    .order('due_at')
    .limit(15);
  if (error) return 'tabela_ausente';
  if (!due?.length) return { enviados: 0 };
  const settings = await loadSettings(db);
  const agents = (await listAgents()) ?? [];
  const out = { enviados: 0, rascunhos: 0, cancelados: 0, falhas: 0, aguardando_horario: 0 };
  for (const f of due) {
    const agent = agents.find((a) => a.slug === f.agent_slug);
    if (!agent?.enabled || !agent.followup_enabled) {
      await close(f.id, 'cancelado', 'agente_desligado');
      out.cancelados++;
      continue;
    }
    if (!followupWindowOpen(agent, now, settings.timezone)) {
      out.aguardando_horario++;
      continue;
    }
    const { data: conv } = await db
      .from('os_conversations')
      .select('id, channel, external_id, display_name, patient_id, lead_id, human_until, archived, last_inbound_at, needs_reply')
      .eq('id', f.conversation_id)
      .maybeSingle();
    if (!conv || conv.archived) {
      await close(f.id, 'cancelado', 'conversa_arquivada');
      out.cancelados++;
      continue;
    }
    if (conv.last_inbound_at && new Date(conv.last_inbound_at) > new Date(f.created_at)) {
      await close(f.id, 'cancelado', 'respondeu');
      out.cancelados++;
      continue;
    }
    if ((conv.human_until && new Date(conv.human_until) > now) || conv.needs_reply) {
      await close(f.id, 'cancelado', 'equipe_assumiu');
      out.cancelados++;
      continue;
    }
    const w = await writeFollowup(agent, conv as AgentConversation, settings, f.reason, f.step, now);
    if (!w.ok) {
      await close(f.id, 'falhou', w.error);
      out.falhas++;
      continue;
    }
    if (agent.mode === 'automatico') {
      const { deliverMessage } = await import('./secretary');
      const r = await deliverMessage(conv.id, w.text, 'secretaria', undefined, agent.slug);
      await close(f.id, r.ok ? 'enviado' : 'falhou', r.ok ? w.text : r.error);
      if (r.ok) out.enviados++;
      else out.falhas++;
    } else {
      const { data: draft } = await db
        .from('os_messages')
        .insert({ conversation_id: conv.id, direction: 'out', author: 'secretaria', body: w.text, status: 'rascunho', agent_slug: agent.slug })
        .select('id')
        .single();
      await createTask({
        kind: 'aprovar_mensagem',
        title: `Aprovar retomada de ${agent.name} para ${conv.display_name ?? conv.external_id}`,
        detail: w.text,
        conversationId: conv.id,
        patientId: conv.patient_id,
        messageId: draft?.id ?? null,
        dedupeKey: `followup:${f.id}`,
      });
      await close(f.id, 'rascunho', w.text);
      out.rascunhos++;
    }
  }
  return out;
}

/** A pessoa respondeu: cancela a retomada pendente. */
export async function cancelFollowupsOnInbound(conversationId: string) {
  await getDb()
    .from('os_followups')
    .update({ status: 'cancelado', result: 'respondeu', done_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('status', 'agendado');
}
