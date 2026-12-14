// Sessões previstas de um mês a partir do plano do paciente. Função pura.
import { addDaysToKey, daysBetweenKeys, lastDayOfMonthKey, weekdayOfKey } from './time';

export type Frequency = 'semanal' | 'quinzenal' | '2x_mes' | '4x_mes' | 'mensal' | 'avulso';

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  semanal: 'Semanal',
  quinzenal: 'Quinzenal (a cada 14 dias)',
  '2x_mes': '2 vezes ao mês',
  '4x_mes': '4 vezes ao mês',
  mensal: 'Mensal (1 vez ao mês)',
  avulso: 'Avulso (sem regra)',
};

export type CarePlan = {
  frequency: Frequency;
  preferredWeekday: number | null;
  anchorDate: string | null; // AAAA-MM-DD, referência da quinzena
};

/** Todas as datas do mês que caem no dia da semana preferido. */
function weekdaysInMonth(competence: string, weekday: number): string[] {
  const last = lastDayOfMonthKey(competence);
  const out: string[] = [];
  for (let key = competence; key <= last; key = addDaysToKey(key, 1)) {
    if (weekdayOfKey(key) === weekday) out.push(key);
  }
  return out;
}

/**
 * Datas previstas no mês (AAAA-MM-01).
 * - semanal: todas as ocorrências do dia preferido
 * - 4x_mes: as quatro primeiras ocorrências
 * - 2x_mes: 1ª e 3ª ocorrência
 * - mensal: 1ª ocorrência
 * - quinzenal: a cada 14 dias a partir da data de referência (pode dar 2 ou 3 no mês)
 * - avulso: nenhuma
 */
export function plannedDates(plan: CarePlan, competence: string): string[] {
  if (plan.frequency === 'avulso' || plan.preferredWeekday === null) return [];
  const all = weekdaysInMonth(competence, plan.preferredWeekday);
  switch (plan.frequency) {
    case 'semanal':
      return all;
    case '4x_mes':
      return all.slice(0, 4);
    case '2x_mes':
      return [all[0], all[2]].filter(Boolean);
    case 'mensal':
      return all.slice(0, 1);
    case 'quinzenal': {
      const anchor = plan.anchorDate ?? all[0];
      return all.filter((key) => {
        const diff = daysBetweenKeys(anchor, key);
        return ((diff % 14) + 14) % 14 === 0;
      });
    }
  }
}
