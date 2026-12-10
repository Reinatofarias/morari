// Cálculo de horários livres. Função pura: recebe tudo e devolve os horários.
import { addDaysToKey, addMinutes, dateKeyInZone, overlaps, wallTimeToUtc, weekdayOfKey, type Interval } from './time';

export type WorkHours = { weekday: number; start: string; end: string };

export type AvailabilityInput = {
  timeZone: string;
  fromKey: string;          // primeiro dia (AAAA-MM-DD, no fuso)
  days: number;             // quantos dias olhar
  workHours: WorkHours[];
  sessionMinutes: number;
  bufferMinutes: number;    // intervalo depois de cada sessão
  minNoticeMinutes: number; // antecedência mínima
  now: Date;
  busy: Interval[];         // sessões ativas, bloqueios, Google e agenda antiga
};

export type Slot = { start: Date; end: Date; dateKey: string };

/**
 * Horários livres: dentro da jornada, a cada (sessão + intervalo) a partir do
 * início de cada turno, respeitando antecedência mínima e tudo o que está ocupado.
 * O intervalo depois da sessão também precisa estar livre de outras sessões.
 */
export function computeSlots(input: AvailabilityInput): Slot[] {
  const step = input.sessionMinutes + input.bufferMinutes;
  const earliest = addMinutes(input.now, input.minNoticeMinutes);
  const slots: Slot[] = [];

  for (let i = 0; i < input.days; i++) {
    const dateKey = addDaysToKey(input.fromKey, i);
    const weekday = weekdayOfKey(dateKey);
    const turns = input.workHours
      .filter((w) => w.weekday === weekday)
      .sort((a, b) => a.start.localeCompare(b.start));

    for (const turn of turns) {
      const turnStart = wallTimeToUtc(dateKey, turn.start, input.timeZone);
      const turnEnd = wallTimeToUtc(dateKey, turn.end, input.timeZone);
      for (let start = turnStart; addMinutes(start, input.sessionMinutes) <= turnEnd; start = addMinutes(start, step)) {
        const end = addMinutes(start, input.sessionMinutes);
        if (start < earliest) continue;
        const withBuffer = { start, end: addMinutes(end, input.bufferMinutes) };
        const clash = input.busy.some((b) => overlaps({ start, end }, b) || overlaps(withBuffer, b));
        if (!clash) slots.push({ start, end, dateKey: dateKeyInZone(start, input.timeZone) });
      }
    }
  }
  return slots;
}
