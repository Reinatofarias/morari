import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAdminAuthenticated } from '@/lib/admin-auth';
import { osBaseForHost, osHref } from './config';

/** Prefixo das rotas do OS para a requisição atual ('' no subdomínio, '/os' no site). */
export async function getOsBase(): Promise<'' | '/os'> {
  const h = await headers();
  return osBaseForHost(h.get('x-forwarded-host') ?? h.get('host'));
}

/**
 * Exige login e devolve o prefixo das rotas.
 *
 * Importante: no Next 16 o layout e a página renderizam em paralelo. Um redirect
 * só no layout NÃO impede que o conteúdo da página seja enviado na resposta.
 * Por isso toda página do OS (e toda leitura de dados) chama esta função.
 */
export async function requireOsSession(): Promise<'' | '/os'> {
  const base = await getOsBase();
  if (!(await isAdminAuthenticated())) redirect(osHref(base, '/entrar'));
  return base;
}

/** Para leituras de dados: falha sem redirecionar se não houver login. */
export async function assertOsSession(): Promise<void> {
  if (!(await isAdminAuthenticated())) throw new Error('unauthorized');
}
