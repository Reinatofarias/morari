import 'server-only';
import { sendNotification, setVapidDetails } from 'web-push';
import { getDb, loadSettings } from '@/lib/os/db';
import { timeInZone } from '@/lib/os/time';

// Notificações no celular (Web Push, padrão aberto: Chrome, Android, iPhone com o app
// instalado na Tela de Início, iOS 16.4+). O texto que aparece na tela bloqueada é
// sempre neutro: nunca nome de paciente, conteúdo de mensagem ou dado clínico.

export const PUSH_TOPICS = [
  { id: 'tarefas', label: 'Pendências novas' },
  { id: 'mensagens', label: 'Mensagens no WhatsApp' },
  { id: 'sessoes', label: 'Sessão começando em 15 minutos' },
  { id: 'financeiro', label: 'Pagamentos recebidos' },
  { id: 'leads', label: 'Leads novos do site' },
] as const;
export type PushTopic = (typeof PUSH_TOPICS)[number]['id'];

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

export function vapidPublicKey(): string | null {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
}

export function isPushConfigured(): boolean {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

let configured = false;
function setup() {
  if (configured) return;
  setVapidDetails(
    process.env.VAPID_SUBJECT?.trim() || 'mailto:contato@matheusmorari.com.br',
    vapidPublicKey()!,
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  configured = true;
}

type SubRow = { id: string; endpoint: string; p256dh: string; auth: string; failures: number };

/** Envia para todos os aparelhos inscritos no tópico. Nunca lança erro. */
export async function sendPush(topic: PushTopic, payload: PushPayload, opts: { dedupeKey?: string } = {}): Promise<number> {
  if (!isPushConfigured()) return 0;
  try {
    const db = getDb();
    if (opts.dedupeKey) {
      const { error } = await db.from('os_push_log').insert({ key: opts.dedupeKey });
      if (error) return 0; // já enviado (ou tabela ausente)
    }
    const { data, error } = await db.from('os_push_subscriptions').select('id, endpoint, p256dh, auth, failures').contains('topics', [topic]);
    if (error || !data?.length) return 0;
    return await deliver(data as SubRow[], payload);
  } catch (error) {
    console.error('[os-push] falhou', (error as Error).message);
    return 0;
  }
}

/** Envia para um aparelho específico (botão "Enviar teste"). */
export async function sendPushTo(endpoint: string, payload: PushPayload): Promise<number> {
  if (!isPushConfigured()) return 0;
  const { data } = await getDb().from('os_push_subscriptions').select('id, endpoint, p256dh, auth, failures').eq('endpoint', endpoint);
  return deliver((data ?? []) as SubRow[], payload);
}

async function deliver(subs: SubRow[], payload: PushPayload): Promise<number> {
  setup();
  const db = getDb();
  const body = JSON.stringify({ url: '/os', ...payload });
  let ok = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 * 60 * 6, urgency: 'high' });
        ok++;
        await db.from('os_push_subscriptions').update({ failures: 0, last_ok_at: new Date().toISOString() }).eq('id', s.id);
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410 || s.failures >= 9) {
          await db.from('os_push_subscriptions').delete().eq('id', s.id); // aparelho desinscrito
        } else {
          await db.from('os_push_subscriptions').update({ failures: s.failures + 1 }).eq('id', s.id);
        }
      }
    }),
  );
  return ok;
}

/** Sessões que começam nos próximos 15–20 minutos (chamado pelo cron). */
export async function notifyUpcomingSessions(now = new Date()): Promise<number> {
  if (!isPushConfigured()) return 0;
  const from = now.toISOString();
  const to = new Date(now.getTime() + 20 * 60_000).toISOString();
  const { data } = await getDb()
    .from('os_sessions')
    .select('id, starts_at')
    .in('status', ['agendada', 'confirmada'])
    .gte('starts_at', from)
    .lt('starts_at', to);
  if (!data?.length) return 0;
  const { timezone } = await loadSettings();
  let sent = 0;
  for (const s of data) {
    const hora = timeInZone(new Date(s.starts_at), timezone);
    sent += await sendPush(
      'sessoes',
      { title: `Sessão às ${hora}`, body: 'Toque para abrir a sessão e o link do Meet.', url: `/os/agenda/sessao/${s.id}`, tag: `sessao-${s.id}` },
      { dedupeKey: `sessao:${s.id}:${s.starts_at}` },
    );
  }
  return sent;
}
