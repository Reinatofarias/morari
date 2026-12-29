'use client';

import { BRAND } from '@/lib/os/brand';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpenCheck, CalendarDays, CircleHelp, Lightbulb, LogOut, MessageCircle, Play, Settings, Sun, Target, UsersRound, Wallet } from 'lucide-react';
import { osHref } from '@/lib/os/config';
import { startGuide } from '@/components/os/guide/store';
import { ThemeToggle } from '@/components/os/ThemeToggle';
import { chapterForPath } from '@/lib/os/guide';

type Base = '' | '/os';

// Itens fixos, sempre na mesma ordem e com os mesmos nomes.
const ITEMS = [
  { path: '/', label: 'Hoje', icon: Sun, badge: 'tasks' },
  { path: '/agenda', label: 'Agenda', icon: CalendarDays, badge: null },
  { path: '/pacientes', label: 'Pacientes', icon: UsersRound, badge: null },
  { path: '/conversas', label: 'Conversas', icon: MessageCircle, badge: 'replies' },
  { path: '/leads', label: 'Leads', icon: Target, badge: null },
  { path: '/financeiro', label: 'Financeiro', icon: Wallet, badge: null },
] as const;

type Counts = { tasks: number; replies: number };

function CountBadge({ value }: { value: number }) {
  if (!value) return null;
  return (
    <span className="ml-auto min-w-5 rounded-md bg-gold/15 px-1.5 py-0.5 text-center font-mono text-[11px] font-medium tabular-nums text-gold">
      {value > 99 ? '99+' : value}
    </span>
  );
}

function isActive(pathname: string, base: Base, path: string) {
  const href = osHref(base, path);
  if (path === '/') return pathname === href || pathname === `${href}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function OsNav({ base, counts }: { base: Base; counts: Counts }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();

  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
    router.replace(osHref(base, '/entrar'));
    router.refresh();
  }

  const settingsActive = isActive(pathname, base, '/configuracoes');
  const helpActive = isActive(pathname, base, '/ajuda');
  const screenChapter = chapterForPath(pathname.slice(base.length) || '/');

  return (
    <>
      {/* Computador: coluna fixa à esquerda */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-r md:border-surface-soft md:bg-surface/60 md:px-3 md:py-5">
        <div className="flex items-center gap-2.5 px-2">
          <Image src="/os/logo-mark.png" alt="" aria-hidden width={28} height={28} className="h-7 w-7 shrink-0 object-contain" priority />
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight text-ice">{BRAND.name}</p>
            <p className="text-[11px] text-muted-light">Consultório</p>
          </div>
        </div>
        <nav aria-label="Menu principal" className="mt-7 flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[11px] font-medium text-muted">Operação</p>
          {ITEMS.map(({ path, label, icon: Icon, badge }) => {
            const active = isActive(pathname, base, path);
            return (
              <Link
                key={path}
                href={osHref(base, path)}
                aria-current={active ? 'page' : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors ${
                  active ? 'bg-surface-soft/70 text-ice' : 'text-muted-light hover:bg-surface-soft/40 hover:text-ice'
                }`}
              >
                <Icon aria-hidden className={`h-4 w-4 ${active ? 'text-gold' : ''}`} strokeWidth={active ? 2.25 : 2} />
                {label}
                {badge ? <CountBadge value={counts[badge]} /> : null}
              </Link>
            );
          })}
        </nav>
        <nav aria-label="Gestão" className="mt-6 flex flex-col gap-0.5">
          <p className="px-2.5 pb-1.5 text-[11px] font-medium text-muted">Gestão</p>
          <Link
            href={osHref(base, '/clinica')}
            aria-current={isActive(pathname, base, '/clinica') ? 'page' : undefined}
            className={`flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors ${
              isActive(pathname, base, '/clinica') ? 'bg-surface-soft/70 text-ice' : 'text-muted-light hover:bg-surface-soft/40 hover:text-ice'
            }`}
          >
            <BookOpenCheck aria-hidden className={`h-4 w-4 ${isActive(pathname, base, '/clinica') ? 'text-gold' : ''}`} />
            Clínica e conteúdo
          </Link>
          <Link
            href={osHref(base, '/inovacao')}
            aria-current={isActive(pathname, base, '/inovacao') ? 'page' : undefined}
            className={`flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors ${
              isActive(pathname, base, '/inovacao') ? 'bg-surface-soft/70 text-ice' : 'text-muted-light hover:bg-surface-soft/40 hover:text-ice'
            }`}
          >
            <Lightbulb aria-hidden className={`h-4 w-4 ${isActive(pathname, base, '/inovacao') ? 'text-gold' : ''}`} />
            Inovação
          </Link>
        </nav>
        <div className="mt-auto flex flex-col gap-0.5 border-t border-surface-soft pt-3">
          <div className="px-1 pb-2">
            <ThemeToggle compact />
          </div>
          <div className="flex items-center gap-0.5">
            <Link
              href={osHref(base, '/ajuda')}
              aria-current={helpActive ? 'page' : undefined}
              className={`flex h-9 flex-1 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors ${
                helpActive ? 'bg-surface-soft/70 text-ice' : 'text-muted-light hover:bg-surface-soft/40 hover:text-ice'
              }`}
            >
              <CircleHelp aria-hidden className="h-4 w-4" />
              Como usar
            </Link>
            {screenChapter ? (
              <button
                type="button"
                onClick={() => startGuide(screenChapter)}
                aria-label="Explicar esta tela"
                title="Explicar esta tela"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-light transition-colors hover:bg-surface-soft/40 hover:text-ice"
              >
                <Play aria-hidden className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <Link
            href={osHref(base, '/configuracoes')}
            aria-current={settingsActive ? 'page' : undefined}
            className={`flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors ${
              settingsActive ? 'bg-surface-soft/70 text-ice' : 'text-muted-light hover:bg-surface-soft/40 hover:text-ice'
            }`}
          >
            <Settings aria-hidden className="h-4 w-4" />
            Configurações
          </Link>
          <button
            type="button"
            onClick={logout}
            className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-medium text-muted-light transition-colors hover:bg-surface-soft/40 hover:text-ice"
          >
            <LogOut aria-hidden className="h-4 w-4" />
            Sair
          </button>
        </div>
      </aside>

      {/* Celular: barra fixa embaixo, com os mesmos cinco itens */}
      <nav
        aria-label="Menu principal"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-surface-soft bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {ITEMS.map(({ path, label, icon: Icon, badge }) => {
          const active = isActive(pathname, base, path);
          const n = badge ? counts[badge] : 0;
          return (
            <Link
              key={path}
              href={osHref(base, path)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${active ? 'text-ice' : 'text-muted-light'}`}
            >
              <Icon aria-hidden className={`h-5 w-5 ${active ? 'text-gold' : ''}`} />
              {label}
              {n > 0 ? <span className="absolute right-3 top-1.5 h-2 w-2 rounded-full bg-gold" aria-label={`${n} pendentes`} /> : null}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
