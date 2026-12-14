import { GridCard } from '@/components/os/GridCard';
import { osHref } from '@/lib/os/config';
import { WEEKDAY_SHORT } from '@/lib/os/format';
import type { SessionView } from '@/lib/os/queries';
import { addDaysToKey, dateKeyInZone, timeInZone, weekdayOfKey } from '@/lib/os/time';

type Item = {
  key: string;
  start: Date;
  end: Date;
  label: string;
  sub?: string;
  href?: string;
  meetUrl?: string | null;
  status?: string;
  tone: 'agendada' | 'confirmada' | 'realizada' | 'falta' | 'proposta' | 'conflito' | 'bloqueio' | 'google' | 'antiga';
};

const TONE: Record<Item['tone'], string> = {
  agendada: 'border-sky-400/60 bg-sky-400/15 text-sky-50',
  confirmada: 'border-emerald-400/60 bg-emerald-400/15 text-emerald-50',
  realizada: 'border-gold/60 bg-gold/15 text-ice',
  falta: 'border-rose-400/50 bg-rose-400/10 text-rose-100',
  proposta: 'border-dashed border-violet-400/60 bg-violet-400/10 text-violet-100',
  conflito: 'border-rose-500 bg-rose-500/25 text-rose-50',
  bloqueio: 'border-surface-soft bg-[repeating-linear-gradient(45deg,color-mix(in_oklab,var(--ui-muted)_14%,transparent)_0,color-mix(in_oklab,var(--ui-muted)_14%,transparent)_6px,transparent_6px,transparent_12px)] text-muted-light',
  google: 'border-surface-soft bg-surface-soft/60 text-muted-light',
  antiga: 'border-sky-400/30 bg-sky-400/5 text-sky-100',
};

const HOUR_PX = 56;

const STATUS_LABEL: Record<string, string> = {
  agendada: 'Agendada',
  confirmada: 'Confirmada',
  realizada: 'Realizada',
  falta: 'Não compareceu',
  proposta: 'Proposta enviada',
};

type Piece = { item: Item; top: number; height: number; lane: number; lanes: number };

const isBackground = (t: Item['tone']) => t === 'bloqueio' || t === 'google';

/**
 * Organiza os cartões de um dia:
 * 1. Some com o "Ocupado no Google" que é só o espelho de uma sessão já mostrada
 *    (mesmo horário de início), para não desenhar dois cartões um sobre o outro.
 * 2. Cartões que se sobrepõem de verdade ficam lado a lado, em colunas.
 */
export function layout(raw: { item: Item; top: number; height: number }[]): Piece[] {
  const sessions = raw.filter((p) => !isBackground(p.item.tone));
  const kept = raw.filter(
    (p) =>
      p.item.tone !== 'google' ||
      !sessions.some((s) => Math.abs(s.item.start.getTime() - p.item.start.getTime()) <= 5 * 60_000 && s.item.end > p.item.start),
  );
  const sorted = [...kept].sort((a, b) => a.top - b.top || b.height - a.height);
  const out: Piece[] = [];
  let cluster: Piece[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((p) => p.lane + 1));
    for (const p of cluster) p.lanes = lanes;
    out.push(...cluster);
    cluster = [];
  };
  for (const p of sorted) {
    if (cluster.length && p.top >= clusterEnd) flush();
    const laneEnds: number[] = [];
    for (const c of cluster) laneEnds[c.lane] = Math.max(laneEnds[c.lane] ?? -1, c.top + c.height);
    let lane = 0;
    while (laneEnds[lane] !== undefined && laneEnds[lane] > p.top) lane++;
    cluster.push({ ...p, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, p.top + p.height);
  }
  if (cluster.length) flush();
  // Ocupados e bloqueios ficam atrás das sessões
  return out.sort((a, b) => Number(!isBackground(a.item.tone)) - Number(!isBackground(b.item.tone)));
}

export function WeekGrid({
  mondayKey,
  tz,
  base,
  sessions,
  blocks,
  busy,
  startHour,
  endHour,
  todayKey,
}: {
  mondayKey: string;
  tz: string;
  base: '' | '/os';
  sessions: SessionView[];
  blocks: { id: string; starts_at: string; ends_at: string; reason: string | null }[];
  busy: { google_event_id: string; starts_at: string; ends_at: string; meet_url?: string | null; title?: string | null }[];
  startHour: number;
  endHour: number;
  todayKey: string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(mondayKey, i));
  const items: Item[] = [
    ...sessions.map<Item>((s) => ({
      key: s.id,
      start: new Date(s.startsAt),
      end: new Date(s.endsAt),
      label: s.name,
      sub: s.kind === 'diagnostico' ? 'Diagnóstico' : undefined,
      href: s.legacy ? undefined : osHref(base, `/agenda/sessao/${s.id}`),
      // Sessões da agenda antiga não guardam o Meet: usa o do evento espelhado no Google
      meetUrl: s.meetUrl ?? busy.find((g) => g.meet_url && Math.abs(new Date(g.starts_at).getTime() - new Date(s.startsAt).getTime()) <= 5 * 60_000)?.meet_url ?? null,
      status: s.legacy ? 'Agenda antiga' : s.needsReschedule ? 'Precisa remarcar' : STATUS_LABEL[s.status] ?? s.status,
      tone: s.legacy ? 'antiga' : s.needsReschedule ? 'conflito' : (s.status as Item['tone']),
    })),
    ...blocks.map<Item>((b) => ({ key: b.id, start: new Date(b.starts_at), end: new Date(b.ends_at), label: 'Bloqueado', sub: b.reason ?? undefined, tone: 'bloqueio' })),
    ...busy.map<Item>((g) => ({ key: g.google_event_id, start: new Date(g.starts_at), end: new Date(g.ends_at), label: 'Ocupado no Google', sub: g.title ?? undefined, meetUrl: g.meet_url ?? null, status: 'Compromisso no Google Agenda', tone: 'google' })),
  ];

  // Cada item é recortado por dia (um bloqueio de vários dias aparece em cada coluna)
  function pieces(dayKey: string) {
    const out: { item: Item; top: number; height: number }[] = [];
    for (const item of items) {
      const startKey = dateKeyInZone(item.start, tz);
      const endKey = dateKeyInZone(new Date(item.end.getTime() - 1), tz);
      if (dayKey < startKey || dayKey > endKey) continue;
      const [sh, sm] = startKey === dayKey ? timeInZone(item.start, tz).split(':').map(Number) : [0, 0];
      const [eh, em] = endKey === dayKey ? timeInZone(item.end, tz).split(':').map(Number) : [24, 0];
      const from = Math.max(sh * 60 + sm, startHour * 60);
      const to = Math.min((eh === 0 && em === 0 && endKey !== dayKey ? 24 : eh) * 60 + em, endHour * 60);
      if (to <= from) continue;
      out.push({ item, top: ((from - startHour * 60) / 60) * HOUR_PX, height: Math.max(((to - from) / 60) * HOUR_PX, 22) });
    }
    return layout(out);
  }

  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);

  return (
    <div className="overflow-x-auto rounded-xl border border-surface-soft bg-surface os-shadow">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-[56px_repeat(7,1fr)] border-b border-surface-soft">
          <div />
          {days.map((d) => (
            <div key={d} className={`px-2 py-3 text-center ${d === todayKey ? 'text-gold' : 'text-muted-light'}`}>
              <p className="text-xs font-medium">{WEEKDAY_SHORT[weekdayOfKey(d)]}</p>
              <p
                className={`mx-auto mt-0.5 grid h-7 w-7 place-items-center rounded-md font-mono text-sm tabular-nums ${
                  d === todayKey ? 'bg-gold font-semibold text-background' : 'text-ice'
                }`}
              >
                {Number(d.slice(8))}
              </p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[56px_repeat(7,1fr)]">
          <div className="relative" style={{ height: hours.length * HOUR_PX }}>
            {hours.map((h, i) => (
              <span key={h} className="absolute right-2 -translate-y-2 font-mono text-[11px] tabular-nums text-muted" style={{ top: i * HOUR_PX }}>
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className={`relative border-l border-surface-soft ${d === todayKey ? 'bg-gold/[0.03]' : ''}`} style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h, i) => (
                <div key={h} className="absolute inset-x-0 border-t border-surface-soft/60" style={{ top: i * HOUR_PX }} />
              ))}
              {pieces(d).map(({ item, top, height, lane, lanes }) => {
                const content = (
                  <>
                    <span className="block truncate pr-3 text-xs font-semibold">{item.label}</span>
                    {height > 34 ? (
                      <span className="block truncate font-mono text-[11px] opacity-80">
                        {timeInZone(item.start, tz)}
                        {item.sub ? ` · ${item.sub}` : ''}
                      </span>
                    ) : null}
                  </>
                );
                const pos = { top, height, left: `calc(${(lane / lanes) * 100}% + 4px)`, width: `calc(${100 / lanes}% - 8px)` };
                const cls = `absolute overflow-hidden rounded-md border border-l-[3px] px-2 py-1 transition ${TONE[item.tone]}`;
                const when = `${WEEKDAY_SHORT[weekdayOfKey(d)]}, ${d.slice(8)}/${d.slice(5, 7)} · ${timeInZone(item.start, tz)}–${timeInZone(item.end, tz)}`;
                return (
                  <GridCard
                    key={`${item.key}-${d}`}
                    className={cls}
                    style={pos}
                    info={{ title: item.label, when, status: item.status, note: item.sub, meetUrl: item.meetUrl, href: item.href }}
                  >
                    {content}
                  </GridCard>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
