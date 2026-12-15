'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { audit, getDb } from '@/lib/os/db';
import { osHref } from '@/lib/os/config';
import { connectInstagram, disconnectInstagram } from '@/lib/os/instagram';
import { assertOsSession, getOsBase } from '@/lib/os/server';

function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

async function back(message: string, kind: 'ok' | 'erro' = 'ok'): Promise<never> {
  const base = await getOsBase();
  redirect(`${osHref(base, '/configuracoes/integracoes')}?${kind}=${encodeURIComponent(message)}`);
}

export async function actionConnectInstagram(form: FormData) {
  await assertOsSession();
  let msg: string;
  try {
    const r = await connectInstagram(str(form, 'token'), str(form, 'account_id'));
    await audit('matheus', 'instagram_conectado', 'instagram', r.username ?? '');
    msg = `Instagram conectado${r.username ? `: @${r.username}` : ''}.`;
  } catch (e) {
    await back(`Não conectou: ${(e as Error).message}`, 'erro');
  }
  revalidatePath('/os/configuracoes/integracoes');
  await back(msg!);
}

export async function actionDisconnectInstagram() {
  await assertOsSession();
  await disconnectInstagram();
  await audit('matheus', 'instagram_desconectado', 'instagram', '');
  await back('Instagram desconectado.');
}

function keywords(raw: string): string[] {
  return Array.from(new Set(raw.split(/[,\n]/).map((k) => k.trim().replace(/^#/, '')).filter((k) => k.length >= 2 && k.length <= 40))).slice(0, 15);
}

export async function actionSaveIgRule(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const row = {
    name: str(form, 'name').slice(0, 60) || 'Regra',
    keywords: keywords(str(form, 'keywords')),
    media_id: str(form, 'media_id').replace(/\D/g, '') || null,
    dm_text: str(form, 'dm_text').slice(0, 900),
    public_reply: str(form, 'public_reply').slice(0, 300) || null,
    create_lead: form.get('create_lead') === 'on',
    enabled: form.get('enabled') === 'on',
    updated_at: new Date().toISOString(),
  };
  if (!row.keywords.length) await back('Coloque pelo menos uma palavra-chave.', 'erro');
  if (!row.dm_text) await back('Escreva a mensagem da DM.', 'erro');
  const db = getDb();
  const { error } = id ? await db.from('os_ig_rules').update(row).eq('id', id) : await db.from('os_ig_rules').insert(row);
  if (error) await back(`Não salvou: ${error.message}`, 'erro');
  revalidatePath('/os/configuracoes/integracoes');
  await back('Regra salva.');
}

export async function actionDeleteIgRule(form: FormData) {
  await assertOsSession();
  await getDb().from('os_ig_rules').delete().eq('id', str(form, 'id'));
  await back('Regra apagada.');
}
