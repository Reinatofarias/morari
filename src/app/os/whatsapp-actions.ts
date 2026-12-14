'use server';

import { redirect } from 'next/navigation';
import { audit } from '@/lib/os/db';
import { evolutionLogout } from '@/lib/os/evolution';
import { osHref } from '@/lib/os/config';
import { assertOsSession, getOsBase } from '@/lib/os/server';

/** Desconecta o número do WhatsApp da Evolution (o QR code precisa ser lido de novo). */
export async function actionEvolutionLogout() {
  await assertOsSession();
  const base = await getOsBase();
  const r = await evolutionLogout();
  if (r.ok) await audit('matheus', 'whatsapp_desconectado', 'evolution', null);
  const q = r.ok ? 'ok=WhatsApp desconectado.' : `erro=${encodeURIComponent(r.error ?? 'Falha ao desconectar.')}`;
  redirect(`${osHref(base, '/configuracoes')}?${q}`);
}
