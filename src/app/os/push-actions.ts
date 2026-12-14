'use server';

import { audit, getDb } from '@/lib/os/db';
import { assertOsSession } from '@/lib/os/server';
import { PUSH_TOPICS, sendPushTo, type PushTopic } from '@/lib/os/push';

type SubscriptionJSON = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

const VALID = new Set<string>(PUSH_TOPICS.map((t) => t.id));

function cleanTopics(topics: string[] | undefined): PushTopic[] {
  return (topics ?? PUSH_TOPICS.map((t) => t.id)).filter((t) => VALID.has(t)) as PushTopic[];
}

/** Guarda o aparelho que ativou as notificações. */
export async function actionPushSubscribe(sub: SubscriptionJSON, label: string, userAgent: string, topics?: string[]) {
  await assertOsSession();
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!endpoint || !p256dh || !auth || !/^https:\/\//.test(endpoint)) return { ok: false, error: 'Inscrição inválida.' };
  const { error } = await getDb()
    .from('os_push_subscriptions')
    .upsert(
      { endpoint, p256dh, auth, label: label.slice(0, 60), user_agent: userAgent.slice(0, 300), topics: cleanTopics(topics), failures: 0 },
      { onConflict: 'endpoint' },
    );
  if (error) {
    console.error('[os-push] inscrição', error.code ?? error.message);
    return { ok: false, error: error.code === '42P01' ? 'Rode o SQL das notificações no Supabase.' : 'Não foi possível salvar.' };
  }
  await audit('matheus', 'push_ativado', 'push', null, { label });
  return { ok: true };
}

export async function actionPushUnsubscribe(endpoint: string) {
  await assertOsSession();
  await getDb().from('os_push_subscriptions').delete().eq('endpoint', endpoint);
  return { ok: true };
}

export async function actionPushTopics(endpoint: string, topics: string[]) {
  await assertOsSession();
  const { error } = await getDb().from('os_push_subscriptions').update({ topics: cleanTopics(topics) }).eq('endpoint', endpoint);
  return { ok: !error };
}

/** Estado deste aparelho no servidor (tópicos escolhidos). */
export async function actionPushStatus(endpoint: string) {
  await assertOsSession();
  const { data } = await getDb().from('os_push_subscriptions').select('topics').eq('endpoint', endpoint).maybeSingle();
  return { subscribed: Boolean(data), topics: (data?.topics as string[] | undefined) ?? [] };
}

export async function actionPushTest(endpoint: string) {
  await assertOsSession();
  const sent = await sendPushTo(endpoint, { title: 'Matheus OS', body: 'Notificações funcionando neste aparelho.', url: '/os/configuracoes', tag: 'teste' });
  return { ok: sent > 0 };
}
