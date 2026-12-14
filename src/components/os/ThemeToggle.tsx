'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

type Pref = 'light' | 'dark' | 'system';

const OPTIONS: { value: Pref; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

function root() {
  return document.querySelector<HTMLElement>('.os-app');
}

function apply(pref: Pref) {
  const el = root();
  if (!el) return;
  const theme = pref === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : pref;
  el.classList.add('os-theme-switching');
  el.setAttribute('data-theme', theme);
  el.setAttribute('data-theme-pref', pref);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('os-theme-switching')));
}

/** Seletor de tema: claro, escuro ou o do sistema. */
// Preferência lida do atributo que o script do layout grava antes da pintura.
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function getPref(): Pref {
  return (root()?.getAttribute('data-theme-pref') as Pref | null) ?? 'system';
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const pref = useSyncExternalStore(subscribe, getPref, () => 'system' as Pref);

  useEffect(() => {
    if (pref !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: light)');
    const onChange = () => apply('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [pref]);

  function choose(next: Pref) {
    try {
      localStorage.setItem('os-theme', next);
    } catch {}
    apply(next);
    listeners.forEach((cb) => cb());
  }

  return (
    <div role="radiogroup" aria-label="Tema" className="inline-flex w-full rounded-lg border border-surface-soft bg-background p-0.5">
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = pref === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => choose(value)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              active ? 'bg-surface text-ice os-shadow' : 'text-muted-light hover:text-ice'
            }`}
          >
            <Icon aria-hidden className="h-3.5 w-3.5" />
            {compact ? null : label}
          </button>
        );
      })}
    </div>
  );
}
