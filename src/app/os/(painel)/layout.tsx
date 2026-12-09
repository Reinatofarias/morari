import Link from 'next/link';
import { Settings } from 'lucide-react';
import { requireOsSession } from '@/lib/os/server';
import { osHref } from '@/lib/os/config';
import { OsNav } from '@/components/os/OsNav';

// Toda tela do OS depende de login e de dados do momento.
export const dynamic = 'force-dynamic';

export default async function OsPainelLayout({ children }: { children: React.ReactNode }) {
  const base = await requireOsSession();

  return (
    <div className="flex min-h-screen">
      <OsNav base={base} />
      <div className="min-w-0 flex-1">
        {/* Celular: cabeçalho com o acesso às configurações */}
        <header className="flex items-center justify-between border-b border-surface-soft px-5 py-4 md:hidden">
          <span className="text-xs uppercase tracking-[0.2em] text-gold">Matheus OS</span>
          <Link href={osHref(base, '/configuracoes')} aria-label="Configurações" className="text-muted-light">
            <Settings aria-hidden className="h-5 w-5" />
          </Link>
        </header>
        <main className="mx-auto w-full max-w-4xl px-5 pb-28 pt-6 md:px-10 md:pb-12 md:pt-10">{children}</main>
      </div>
    </div>
  );
}
