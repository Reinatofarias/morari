// Números do painel individual do paciente. Função pura, testada.
import { addDaysToKey, dateKeyInZone } from './time';

export type StatSession = {
  status: string;
  startsAt: string;
  rescheduled?: boolean;
};

export type PatientStats = {
  total: number;
  thisMonth: number;
  lastMonth: number;
  first: string | null;      // primeira realizada
  last: string | null;       // última realizada
  next: string | null;       // próxima agendada ou confirmada
  cancelled: number;         // canceladas (sem contar remarcações)
  rescheduled: number;       // remarcadas para outro horário
  missed: number;            // faltas
  pending: number;           // já passaram e ainda sem registro (agendada ou confirmada)
  proposals: number;         // horários propostos aguardando resposta
};

export function patientStats(sessions: StatSession[], tz: string, now = new Date()): PatientStats {
  const todayKey = dateKeyInZone(now, tz);
  const monthNow = todayKey.slice(0, 7);
  const monthPrev = addDaysToKey(`${monthNow}-01`, -1).slice(0, 7);
  const sorted = [...sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const done = sorted.filter((s) => s.status === 'realizada');
  const active = (s: StatSession) => s.status === 'agendada' || s.status === 'confirmada';
  const monthOf = (s: StatSession) => dateKeyInZone(new Date(s.startsAt), tz).slice(0, 7);

  return {
    total: done.length,
    thisMonth: done.filter((s) => monthOf(s) === monthNow).length,
    lastMonth: done.filter((s) => monthOf(s) === monthPrev).length,
    first: done[0]?.startsAt ?? null,
    last: done.at(-1)?.startsAt ?? null,
    next: sorted.find((s) => active(s) && new Date(s.startsAt) > now)?.startsAt ?? null,
    cancelled: sorted.filter((s) => s.status === 'cancelada' && !s.rescheduled).length,
    rescheduled: sorted.filter((s) => s.status === 'cancelada' && s.rescheduled).length,
    missed: sorted.filter((s) => s.status === 'falta').length,
    pending: sorted.filter((s) => active(s) && new Date(s.startsAt) <= now).length,
    proposals: sorted.filter((s) => s.status === 'proposta').length,
  };
}
