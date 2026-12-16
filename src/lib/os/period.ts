// Barra de período padrão dos relatórios: Hoje, Ontem, Semana, Mês, 30d, Ano ou um período escolhido.
import { addDaysToKey, dateKeyInZone, mondayOfKey, wallTimeToUtc } from './time';

export const PERIODS = [
  { key: 'hoje', label: 'Hoje' },
  { key: 'ontem', label: 'Ontem' },
  { key: 'semana', label: 'Semana' },
  { key: 'mes', label: 'Mês' },
  { key: '30d', label: '30d' },
  { key: 'ano', label: 'Ano' },
] as const;

export type PeriodKey = (typeof PERIODS)[number]['key'] | 'custom';

export type Period = { key: PeriodKey; from: Date; to: Date; fromKey: string; toKey: string; label: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function br(key: string) {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
}

/** Converte os parâmetros da URL (p, de, ate) num intervalo [from, to) no fuso do consultório. */
export function resolvePeriod(params: { p?: string; de?: string; ate?: string }, tz: string, now = new Date(), fallback: PeriodKey = '30d'): Period {
  const today = dateKeyInZone(now, tz);
  let key = (params.p ?? fallback) as PeriodKey;
  let fromKey: string;
  let toKey: string; // inclusivo
  if (key === 'custom' && params.de && DAY.test(params.de)) {
    fromKey = params.de;
    toKey = params.ate && DAY.test(params.ate) && params.ate >= params.de ? params.ate : today;
    if (toKey < fromKey) toKey = fromKey;
  } else {
    if (!PERIODS.some((p) => p.key === key)) key = fallback;
    switch (key) {
      case 'hoje':
        fromKey = toKey = today;
        break;
      case 'ontem':
        fromKey = toKey = addDaysToKey(today, -1);
        break;
      case 'semana':
        fromKey = mondayOfKey(today);
        toKey = today;
        break;
      case 'mes':
        fromKey = `${today.slice(0, 7)}-01`;
        toKey = today;
        break;
      case 'ano':
        fromKey = `${today.slice(0, 4)}-01-01`;
        toKey = today;
        break;
      default:
        key = '30d';
        fromKey = addDaysToKey(today, -29);
        toKey = today;
    }
  }
  const from = wallTimeToUtc(fromKey, '00:00', tz);
  const to = wallTimeToUtc(addDaysToKey(toKey, 1), '00:00', tz);
  const label = fromKey === toKey ? br(fromKey) : `${br(fromKey)} a ${br(toKey)}`;
  return { key, from, to, fromKey, toKey, label };
}
