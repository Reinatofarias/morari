import { assertOsSession } from './server';
import { getAgendaAdminClient } from '@/lib/agenda/admin-server';
import { LEGACY_AGENDA_ZONE, OS_TIMEZONE, dateKeyInZone, timeInZone, wallTimeToUtc } from './config';

export type TodaySession = {
  id: string;
  start: string; // HH:MM no fuso do consultório
  end: string;
  name: string;
  kind: string;
  status: string;
};

export type TodayResult =
  | { ok: true; sessions: TodaySession[] }
  | { ok: false; reason: 'not_configured' | 'error' };

/**
 * Sessões de hoje no fuso do consultório, lidas da agenda atual.
 * Só dados administrativos: nome, horário, tipo e status. Nada de observações.
 */
export async function getTodaySessions(now = new Date()): Promise<TodayResult> {
  await assertOsSession();
  let client;
  try {
    client = getAgendaAdminClient();
  } catch {
    return { ok: false, reason: 'not_configured' };
  }

  const today = dateKeyInZone(now, OS_TIMEZONE);
  // A data gravada é a de Brasília; perto da meia-noite ela pode ser outra.
  const dates = [...new Set([today, dateKeyInZone(now, LEGACY_AGENDA_ZONE)])];

  const { data, error } = await client
    .from('appointments')
    .select('id, date, start_time, end_time, name, kind, status')
    .in('date', dates)
    .neq('status', 'cancelado')
    .order('start_time', { ascending: true });

  if (error) {
    console.error('[os-today] falha ao ler a agenda', error.code ?? error.message);
    return { ok: false, reason: 'error' };
  }

  const sessions = (data ?? [])
    .map((row) => {
      const start = wallTimeToUtc(row.date, String(row.start_time).slice(0, 5), LEGACY_AGENDA_ZONE);
      const end = wallTimeToUtc(row.date, String(row.end_time).slice(0, 5), LEGACY_AGENDA_ZONE);
      return { row, start, end };
    })
    .filter(({ start }) => dateKeyInZone(start, OS_TIMEZONE) === today)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map(({ row, start, end }) => ({
      id: row.id as string,
      start: timeInZone(start, OS_TIMEZONE),
      end: timeInZone(end, OS_TIMEZONE),
      name: row.name as string,
      kind: (row.kind as string) ?? 'Atendimento',
      status: row.status as string,
    }));

  return { ok: true, sessions };
}
