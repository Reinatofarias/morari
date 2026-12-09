import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isAdminAuthenticated } from '@/lib/admin-auth';
import { getOsBase } from '@/lib/os/server';
import { osHref } from '@/lib/os/config';
import { LoginForm } from '@/components/os/LoginForm';

export const metadata: Metadata = { title: 'Entrar' };

export default async function OsLoginPage() {
  const base = await getOsBase();
  if (await isAdminAuthenticated()) redirect(osHref(base, '/'));

  return (
    <main className="min-h-screen flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <p className="text-xs uppercase tracking-[0.2em] text-gold">Matheus OS</p>
        <h1 className="mt-2 font-display text-3xl text-ice">Entrar</h1>
        <p className="mt-2 text-sm text-muted-light">Use o mesmo e-mail e senha do painel.</p>
        <LoginForm home={osHref(base, '/')} />
      </div>
    </main>
  );
}
