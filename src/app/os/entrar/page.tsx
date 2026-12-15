import { BRAND } from '@/lib/os/brand';
import Image from 'next/image';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isAdminAuthenticated } from '@/lib/admin-auth';
import { getOsBase } from '@/lib/os/server';
import { osHref } from '@/lib/os/config';
import { LoginForm } from '@/components/os/LoginForm';
import { ThemeToggle } from '@/components/os/ThemeToggle';

export const metadata: Metadata = { title: 'Entrar' };

export default async function OsLoginPage() {
  const base = await getOsBase();
  if (await isAdminAuthenticated()) redirect(osHref(base, '/'));

  return (
    <main className="relative flex min-h-screen items-center justify-center px-5 py-12">
      <div className="absolute right-4 top-4 w-28">
        <ThemeToggle compact />
      </div>
      <div className="w-full max-w-sm rounded-2xl border border-surface-soft bg-surface p-7 os-shadow-lg">
        <Image src="/os/logo-mark.png" alt="" aria-hidden width={36} height={36} className="h-9 w-9 shrink-0 object-contain" priority />
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-ice">Entrar no {BRAND.name}</h1>
        <p className="mt-1 text-sm text-muted-light">Use o mesmo e-mail e senha do painel.</p>
        <LoginForm home={osHref(base, '/')} />
      </div>
    </main>
  );
}
