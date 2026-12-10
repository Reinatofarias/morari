import Link from 'next/link';
import { Settings } from 'lucide-react';
import { requireOsSession } from '@/lib/os/server';
import { osHref } from '@/lib/os/config';
import { OsNav } from '@/components/os/OsNav';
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
        <header className="flex items-center justify-between border-b border-surface-soft px-5 py-4 md:hidden">
          <span className="text-xs uppercase tracking-[0.2em] text-gold">Matheus OS</span>
          <Link href={osHref(base, '/configuracoes')} aria-label="Configurações" className="text-muted-light">
            <Settings aria-hidden className="h-5 w-5" />
          </Link>
        </header>
        <main className="mx-auto w-full max-w-6xl px-5 pb-28 pt-6 md:px-10 md:pb-12 md:pt-10">{children}</main>
      </div>
    </div>
  );
}
