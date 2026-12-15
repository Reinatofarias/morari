import 'server-only';
// Mensagens do sistema para o WhatsApp pessoal do profissional (o "orquestrador"):
// resumo do dia e avisos importantes. Saem pelo número do consultório.
import { claimWebhookEvent, getDb, loadSettings, toE164 } from './db';
import { addDaysToKey, dateKeyInZone, timeInZone, wallTimeToUtc } from './time';
import { sendText } from './whatsapp';

type ProOptions = { phone: string | null; dailyAt: string | null; alerts: boolean };

async function proOptions(): Promise<ProOptions> {
  const { data } = await getDb().from('os_settings').select('*').eq('id', 1).single();
  return {
    phone: toE164(data?.matheus_whatsapp ?? null),
    dailyAt: typeof data?.assistant_daily_summary_at === 'string' ? data.assistant_daily_summary_at : null,
    alerts: data?.assistant_alerts !== false,
  };
}

/** Envia ao profissional e guarda na conversa dele. */
export async function messagePro(text: string): Promise<boolean> {
  const { phone } = await proOptions();
  if (!phone) return false;
  const res = await sendText(phone, text);
  if (!res.ok) return false;
  const db = getDb();
  let { data: conv } = await db.from('os_conversations').select('id').eq('channel', 'whatsapp').eq('external_id', phone).maybeSingle();
  if (!conv) conv = (await db.from('os_conversations').insert({ channel: 'whatsapp', external_id: phone, display_name: 'Você (assistente)' }).select('id').single()).data;
  if (conv) {
    await db.from('os_messages').insert({ conversation_id: conv.id, direction: 'out', author: 'sistema', body: text, status: 'enviada', external_id: res.externalId });
    await db.from('os_conversations').update({ last_message_at: new Date().toISOString() }).eq('id', conv.id);
  }
  return true;
}

const ALERT_KINDS = new Set(['crise', 'aprovar_mensagem', 'fora_do_fluxo', 'falha_envio']);

/** Aviso curto ao profissional quando nasce uma pendência importante. */
export async function alertPro(task: { kind: string; title: string; priority?: string; conversationId?: string | null }) {
  if (!ALERT_KINDS.has(task.kind) && task.priority !== 'urgente') return;
  const opts = await proOptions();
  if (!opts.alerts || !opts.phone) return;
  // Não avisa sobre a própria conversa com o assistente
  if (task.conversationId) {
    const { data } = await getDb().from('os_conversations').select('external_id').eq('id', task.conversationId).maybeSingle();
    if (data?.external_id === opts.phone) return;
  }
  const icon = task.kind === 'crise' || task.priority === 'urgente' ? '🚨' : task.kind === 'aprovar_mensagem' ? '✍️' : '📌';
  await messagePro(`${icon} ${task.title}\nAbra o OS para ver.`);
}

/** Resumo do dia, uma vez por dia no horário escolhido (chamado pelo cron). */
export async function dailySummaryIfDue(now = new Date()): Promise<'enviado' | 'fora_do_horario' | 'desligado' | 'ja_enviado'> {
  const opts = await proOptions();
  if (!opts.dailyAt || !opts.phone) return 'desligado';
  const settings = await loadSettings();
  const tz = settings.timezone;
  const today = dateKeyInZone(now, tz);
  if (timeInZone(now, tz) < opts.dailyAt) return 'fora_do_horario';
  if (!(await claimWebhookEvent('resumo_diario', today))) return 'ja_enviado';

  const db = getDb();
  const from = wallTimeToUtc(today, '00:00', tz);
  const to = wallTimeToUtc(addDaysToKey(today, 1), '00:00', tz);
  const [{ data: sessions }, { data: tasks }] = await Promise.all([
    db
      .from('os_sessions')
      .select('starts_at, status, contact_name, os_patients(name)')
      .gte('starts_at', from.toISOString())
      .lt('starts_at', to.toISOString())
      .in('status', ['agendada', 'confirmada'])
      .order('starts_at'),
    db.from('os_tasks').select('title, priority').eq('status', 'aberta').order('created_at', { ascending: false }).limit(5),
  ]);
  const { count: openCount } = await db.from('os_tasks').select('id', { count: 'exact', head: true }).eq('status', 'aberta');

  const lines = ['Bom dia! Seu dia:'];
  if (sessions?.length) {
    for (const s of sessions) {
      const who = (s.os_patients as { name?: string } | null)?.name ?? s.contact_name ?? 'Contato';
      lines.push(`• ${timeInZone(new Date(s.starts_at), tz)} ${who}${s.status === 'confirmada' ? ' ✓' : ''}`);
    }
  } else {
    lines.push('• Nenhuma sessão marcada hoje.');
  }
  if (openCount) {
    lines.push('', `Pendências: ${openCount}`);
    for (const t of tasks ?? []) lines.push(`• ${t.priority === 'urgente' ? '🚨 ' : ''}${t.title}`);
  }
  lines.push('', 'Responda aqui se precisar de algo (ex.: "quem ainda não marcou este mês?").');
  await messagePro(lines.join('\n'));
  return 'enviado';
}
