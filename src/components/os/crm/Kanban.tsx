'use client';

import Link from 'next/link';
import { useOptimistic, useState, useTransition } from 'react';
import { GripVertical } from 'lucide-react';

export type KanbanCard = {
  id: string;
  column: string;
  title: string;
  href: string;
  lines?: string[];
  badge?: string | null;
  value?: number | null;
  chance?: number | null;
  foot?: string | null;
};

export type KanbanColumn = {
  key: string;
  label: string;
  dot: string;
  hint?: string;
  chance?: number | null;
};

const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/**
 * Quadro com arrastar e soltar entre colunas. No celular (sem arrastar) cada cartão tem um
 * seletor "Mover para". A mudança aparece na hora e é confirmada pelo servidor.
 */
export function Kanban({
  columns,
  cards,
  move,
  showMoney = false,
  emptyText = 'Arraste um cartão para cá',
}: {
  columns: KanbanColumn[];
  cards: KanbanCard[];
  move: (id: string, column: string) => Promise<{ ok: boolean; error?: string }>;
  showMoney?: boolean;
  emptyText?: string;
}) {
  const [optimistic, apply] = useOptimistic(cards, (state: KanbanCard[], m: { id: string; column: string }) =>
    state.map((c) => (c.id === m.id ? { ...c, column: m.column } : c)),
  );
  const [, startTransition] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function doMove(id: string, column: string) {
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.column === column) return;
    setError(null);
    startTransition(async () => {
      apply({ id, column });
      const r = await move(id, column);
      if (!r.ok) setError(r.error ?? 'Não foi possível mover.');
    });
  }

  return (
    <>
      {error ? <p className="mb-3 rounded-lg border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-sm text-rose-300">{error}</p> : null}
      <div data-guide="quadro" className="-mx-4 overflow-x-auto px-4 pb-3">
        <div className="flex min-w-max gap-3">
          {columns.map((col) => {
            const items = optimistic.filter((c) => c.column === col.key);
            let total = 0;
            let weighted = 0;
            for (const c of items) {
              const v = Number(c.value ?? 0);
              if (v > 0) {
                total += v;
                const ch = c.chance ?? col.chance ?? null;
                if (ch !== null) weighted += (v * ch) / 100;
              }
            }
            return (
              <section
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(col.key);
                }}
                onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) doMove(id, col.key);
                }}
                className={`flex w-64 shrink-0 flex-col rounded-xl border bg-surface transition-colors ${
                  over === col.key ? 'border-gold/70 bg-gold/5' : 'border-surface-soft'
                }`}
              >
                <header className="border-b border-surface-soft px-3 py-2.5" title={col.hint}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ice">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${col.dot}`} />
                      <span className="truncate">{col.label}</span>
                    </span>
                    <span className="rounded-full bg-surface-soft/70 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-light">{items.length}</span>
                  </div>
                  {showMoney ? (
                    <div className="mt-1.5 flex items-baseline justify-between text-xs">
                      <span className="font-semibold tabular-nums text-ice">{money(total)}</span>
                      <span className="tabular-nums text-muted-light">
                        {col.chance !== null && col.chance !== undefined ? `${col.chance}% · ` : ''}
                        {money(weighted)} prov.
                      </span>
                    </div>
                  ) : null}
                </header>
                <ul className="max-h-[62vh] min-h-24 flex-1 space-y-2 overflow-y-auto p-2">
                  {items.length === 0 ? <li className="rounded-lg border border-dashed border-surface-soft px-2 py-5 text-center text-xs text-muted">{emptyText}</li> : null}
                  {items.map((card) => (
                    <li
                      key={card.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', card.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      className="group cursor-grab rounded-lg border border-surface-soft bg-background/50 p-3 transition-shadow hover:border-muted/50 hover:shadow-sm active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-1.5">
                        <GripVertical aria-hidden className="mt-0.5 hidden h-4 w-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100 md:block" />
                        <div className="min-w-0 flex-1">
                          <Link href={card.href} className="block truncate text-sm font-medium text-ice hover:text-gold">
                            {card.title}
                          </Link>
                          {card.lines?.filter(Boolean).map((l, i) => (
                            <p key={i} className="truncate text-xs text-muted-light">
                              {l}
                            </p>
                          ))}
                          {showMoney && (card.value || card.chance !== null) ? (
                            <p className="mt-1.5 flex items-center justify-between text-xs">
                              <span className="font-medium tabular-nums text-ice">{card.value ? money(Number(card.value)) : 'Sem valor'}</span>
                              {card.chance !== null && card.chance !== undefined ? (
                                <span className="rounded-full bg-gold/10 px-1.5 py-0.5 text-[11px] font-medium text-gold">{card.chance}%</span>
                              ) : null}
                            </p>
                          ) : null}
                          {card.badge ? <p className="mt-1.5 rounded bg-gold/10 px-2 py-1 text-xs text-gold">{card.badge}</p> : null}
                          {card.foot ? <p className="mt-1.5 text-[11px] text-muted">{card.foot}</p> : null}
                        </div>
                      </div>
                      <select
                        aria-label="Mover para"
                        value={card.column}
                        onChange={(e) => doMove(card.id, e.target.value)}
                        className="mt-2 w-full rounded-md border border-surface-soft bg-surface px-2 py-1 text-xs text-muted-light md:hidden"
                      >
                        {columns.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <p className="mt-1 hidden text-xs text-muted md:block">Arraste os cartões entre as colunas. No celular, use “Mover para” em cada cartão.</p>
    </>
  );
}
