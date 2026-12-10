import { dateKeyInZone, timeInZone } from './time';

export const WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function whenLabel(iso: string, tz: string, opts: { withWeekday?: boolean } = {}) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat('pt-BR', {
    timeZone: tz,
    day: '2-digit',
    month: '2-digit',
    ...(opts.withWeekday ? { weekday: 'short' } : {}),
  })
    .format(d)
    .replace('.', '');
  return `${date} · ${timeInZone(d, tz)}`;
}

export function relativeDay(iso: string, tz: string, now = new Date()) {
  const key = dateKeyInZone(new Date(iso), tz);
  const today = dateKeyInZone(now, tz);
  const tomorrow = dateKeyInZone(new Date(now.getTime() + 86400000), tz);
  if (key === today) return 'Hoje';
  if (key === tomorrow) return 'Amanhã';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(iso)).replace('.', '');
}

export function ago(iso: string | null, now = new Date()) {
  if (!iso) return 'nunca';
  const min = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dia(s)`;
}

export function phoneLabel(e164: string | null) {
  if (!e164) return '—';
  const d = e164.replace(/\D/g, '');
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

export const TASK_KIND_LABEL: Record<string, string> = {
  remarcar: 'Remarcar',
  aprovar_mensagem: 'Aprovar envio',
  fora_do_fluxo: 'Precisa de você',
  crise: 'Urgente',
  conflito_agenda: 'Conflito de agenda',
  cobranca: 'Cobrança',
  falha_envio: 'Falha',
  agenda_desatualizada: 'Agenda',
};
