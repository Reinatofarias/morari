// Prontuário trancado: mesmo com o painel aberto, ler ou escrever conteúdo clínico
// exige digitar a senha de novo. O desbloqueio vale 15 minutos neste navegador.
import { timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { signWithSessionSecret } from '@/lib/admin-auth';
import { assertOsSession } from './server';

export const CLINICAL_COOKIE = 'os_clinical_unlock';
export const CLINICAL_UNLOCK_MINUTES = 15;

export function clinicalToken(expiresAt: number): string | null {
  const sig = signWithSessionSecret(String(expiresAt), 'clinical');
  return sig ? `${expiresAt}.${sig}` : null;
}

export function isValidClinicalToken(token: string | undefined, now = Date.now()): boolean {
  if (!token) return false;
  const [exp, sig] = token.split('.');
  const expiresAt = Number(exp);
  if (!Number.isFinite(expiresAt) || expiresAt < now || !sig) return false;
  const expected = signWithSessionSecret(exp, 'clinical');
  if (!expected) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function isClinicalUnlocked(): Promise<boolean> {
  const store = await cookies();
  return isValidClinicalToken(store.get(CLINICAL_COOKIE)?.value);
}

/** Para leituras e ações clínicas: exige login e prontuário destravado. */
export async function assertClinicalAccess(): Promise<void> {
  await assertOsSession();
  if (!(await isClinicalUnlocked())) throw new Error('prontuario_trancado');
}
