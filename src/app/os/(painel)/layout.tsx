import { BRAND } from '@/lib/os/brand';
import Image from 'next/image';
import Link from 'next/link';
import { BookOpenCheck, CircleHelp, Lightbulb, Settings } from 'lucide-react';
import { requireOsSession } from '@/lib/os/server';
import { osHref } from '@/lib/os/config';
import { GuideTour } from '@/components/os/guide/GuideTour';
import { OsNav } from '@/components/os/OsNav';
import { ThemeToggle } from '@/components/os/ThemeToggle';
import { getDb } from '@/lib/os/db';

async function navCounts() {
  try {
    const db = getDb();
    const [tasks, replies] = await Promise.all([
      db.from('os_tasks').select('id', { count: 'exact', head: true }).eq('status', 'aberta'),
      db.from('os_conversations').select('id', { count: 'exact', head: true }).eq('needs_reply', true),
    ]);
    return { tasks: tasks.count ?? 0, replies: replies.count ?? 0 };
  } catch {
    return { tasks: 0, replies: 0 };
  }
}

// Toda tela do OS depende de login e de dados do momento.
export const dynamic = 'force-dynamic';

export default async function OsPainelLayout({ children }: { children: React.ReactNode }) {
  const base = await requireOsSession();
  const counts = await navCounts();

  return (
    <div className="flex min-h-screen">
      <OsNav base={base} counts={counts} />
      <div className="min-w-0 flex-1">
        {/* Celular: cabeçalho com o acesso às configurações */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-surface-soft bg-background/90 px-4 py-3 backdrop-blur md:hidden">
          <span className="flex min-w-0 items-center gap-2">
            <Image src="/os/logo-mark.png" alt="" aria-hidden width={24} height={24} className="h-6 w-6 shrink-0 object-contain" priority />
            <span className="hidden whitespace-nowrap text-sm font-semibold tracking-tight text-ice min-[430px]:inline">{BRAND.name}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <span className="w-24">
              <ThemeToggle compact />
            </span>
            <Link href={osHref(base, '/clinica')} aria-label="Clínica e conteúdo" className="grid h-9 w-9 place-items-center rounded-md text-muted-light hover:bg-surface-soft/50 hover:text-ice">
              <BookOpenCheck aria-hidden className="h-[18px] w-[18px]" />
            </Link>
            <Link href={osHref(base, '/inovacao')} aria-label="Inovação" className="grid h-9 w-9 place-items-center rounded-md text-muted-light hover:bg-surface-soft/50 hover:text-ice">
              <Lightbulb aria-hidden className="h-[18px] w-[18px]" />
            </Link>
            <Link href={osHref(base, '/ajuda')} aria-label="Como usar" className="grid h-9 w-9 place-items-center rounded-md text-muted-light hover:bg-surface-soft/50 hover:text-ice">
              <CircleHelp aria-hidden className="h-[18px] w-[18px]" />
            </Link>
            <Link href={osHref(base, '/configuracoes')} aria-label="Configurações" className="grid h-9 w-9 place-items-center rounded-md text-muted-light hover:bg-surface-soft/50 hover:text-ice">
              <Settings aria-hidden className="h-[18px] w-[18px]" />
            </Link>
          </span>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:px-10 md:pb-14 md:pt-10">{children}</main>
      </div>
      <GuideTour base={base} />
    </div>
  );
}
