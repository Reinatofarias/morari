'use client';

import { useSyncExternalStore } from 'react';
import { CheckCircle2, Play } from 'lucide-react';
import { Button } from '@/components/os/ui';
import { GUIDE } from '@/lib/os/guide';
import { getServerState, getState, startGuide, subscribe } from './store';

export function GuideIndex() {
  const { done } = useSyncExternalStore(subscribe, getState, getServerState);
  const total = GUIDE.reduce((n, c) => n + c.steps.length, 0);
  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-surface-soft bg-surface p-5 os-shadow">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-ice">Guia completo</h2>
          <p className="mt-1 text-sm text-muted-light">
            {total} passos curtos, em todas as telas. Você pode parar quando quiser. Vistos neste aparelho: {done.length} de {GUIDE.length} partes.
          </p>
        </div>
        <Button type="button" onClick={() => startGuide('inicio', true)}>
          <Play aria-hidden className="h-4 w-4" />
          Começar do início
        </Button>
      </section>
      <h2 className="mb-3 mt-8 text-sm font-semibold tracking-tight text-ice">Ou escolha uma parte</h2>
      <ul className="divide-y divide-surface-soft overflow-hidden rounded-xl border border-surface-soft bg-surface os-shadow">
        {GUIDE.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => startGuide(c.id)}
              className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-surface-soft/40"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ice">{c.title}</span>
                <span className="block text-sm text-muted-light">{c.summary}</span>
              </span>
              {done.includes(c.id) ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-200">
                  <CheckCircle2 aria-hidden className="h-4 w-4" />
                  Visto
                </span>
              ) : null}
              <span className="shrink-0 text-xs tabular-nums text-muted-light">{c.steps.length === 1 ? '1 passo' : `${c.steps.length} passos`}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
