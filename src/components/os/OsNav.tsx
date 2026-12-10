'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, LogOut, MessageCircle, Settings, Sun, Target, UsersRound, Wallet } from 'lucide-react';
import { osHref } from '@/lib/os/config';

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
    <span className="ml-auto rounded-full bg-gold/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-gold">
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

  return (
    <>
      {/* Computador: coluna fixa à esquerda */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-surface-soft md:px-4 md:py-6">
        <p className="px-3 text-xs uppercase tracking-[0.2em] text-gold">Matheus OS</p>
        <nav aria-label="Menu principal" className="mt-6 flex flex-col gap-1">
          {ITEMS.map(({ path, label, icon: Icon, badge }) => {
            const active = isActive(pathname, base, path);
            return (
              <Link
                key={path}
                href={osHref(base, path)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] ${
                  active ? 'bg-surface text-ice' : 'text-muted-light hover:bg-surface hover:text-ice'
                }`}
              >
                <Icon aria-hidden className={`h-5 w-5 ${active ? 'text-gold' : ''}`} />
                {label}
                {badge ? <CountBadge value={counts[badge]} /> : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-1 border-t border-surface-soft pt-4">
          <Link
            href={osHref(base, '/configuracoes')}
            aria-current={settingsActive ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm ${
              settingsActive ? 'bg-surface text-ice' : 'text-muted-light hover:bg-surface hover:text-ice'
            }`}
          >
            <Settings aria-hidden className="h-5 w-5" />
            Configurações
          </Link>
          <button
            type="button"
            onClick={logout}
            className="flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm text-muted-light hover:bg-surface hover:text-ice"
          >
            <LogOut aria-hidden className="h-5 w-5" />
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
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? 'text-ice' : 'text-muted-light'}`}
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
