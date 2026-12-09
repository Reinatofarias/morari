'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, LogOut, MessageCircle, Settings, Sun, Target, UsersRound } from 'lucide-react';
import { osHref } from '@/lib/os/config';

type Base = '' | '/os';

// Cinco itens fixos, sempre na mesma ordem e com os mesmos nomes.
const ITEMS = [
  { path: '/', label: 'Hoje', icon: Sun },
  { path: '/conversas', label: 'Conversas', icon: MessageCircle },
  { path: '/agenda', label: 'Agenda', icon: CalendarDays },
  { path: '/pacientes', label: 'Pacientes', icon: UsersRound },
  { path: '/leads', label: 'Leads', icon: Target },
] as const;

function isActive(pathname: string, base: Base, path: string) {
  const href = osHref(base, path);
  if (path === '/') return pathname === href || pathname === `${href}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function OsNav({ base }: { base: Base }) {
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
          {ITEMS.map(({ path, label, icon: Icon }) => {
            const active = isActive(pathname, base, path);
            return (
              <Link
                key={path}
                href={osHref(base, path)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-3 text-base ${
                  active ? 'bg-surface text-ice' : 'text-muted-light hover:bg-surface hover:text-ice'
                }`}
              >
                <Icon aria-hidden className={`h-5 w-5 ${active ? 'text-gold' : ''}`} />
                {label}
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
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-surface-soft bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {ITEMS.map(({ path, label, icon: Icon }) => {
          const active = isActive(pathname, base, path);
          return (
            <Link
              key={path}
              href={osHref(base, path)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-1 py-3 text-xs ${active ? 'text-ice' : 'text-muted-light'}`}
            >
              <Icon aria-hidden className={`h-5 w-5 ${active ? 'text-gold' : ''}`} />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
