import { describe, expect, it } from 'vitest';
import { patientStats } from '../patient-stats';
import { plannedDates } from '../recurrence';

const tz = 'America/Porto_Velho';
const now = new Date('2026-12-14T15:00:00Z'); // 14/12 11h em Porto Velho

describe('painel do paciente', () => {
  const sessions = [
    { status: 'realizada', startsAt: '2026-10-05T13:00:00Z' },
    { status: 'realizada', startsAt: '2026-11-02T13:00:00Z' },
    { status: 'realizada', startsAt: '2026-11-16T13:00:00Z' },
    { status: 'realizada', startsAt: '2026-12-07T13:00:00Z' },
    { status: 'cancelada', startsAt: '2026-11-09T13:00:00Z', rescheduled: true },
    { status: 'cancelada', startsAt: '2026-11-23T13:00:00Z' },
    { status: 'falta', startsAt: '2026-11-30T13:00:00Z' },
    { status: 'agendada', startsAt: '2026-12-14T13:00:00Z' }, // já passou, sem registro
    { status: 'confirmada', startsAt: '2026-12-21T13:00:00Z' },
    { status: 'proposta', startsAt: '2026-12-28T13:00:00Z' },
  ];
  const s = patientStats(sessions, tz, now);

  it('conta realizadas no total, no mês e no mês anterior', () => {
    expect(s.total).toBe(4);
    expect(s.thisMonth).toBe(1);
    expect(s.lastMonth).toBe(2);
  });

  it('acha primeira, última e próxima', () => {
    expect(s.first).toBe('2026-10-05T13:00:00Z');
    expect(s.last).toBe('2026-12-07T13:00:00Z');
    expect(s.next).toBe('2026-12-21T13:00:00Z');
  });

  it('separa canceladas, remarcadas, faltas, pendentes e propostas', () => {
    expect(s).toMatchObject({ cancelled: 1, rescheduled: 1, missed: 1, pending: 1, proposals: 1 });
  });

  it('mês anterior em janeiro é dezembro do ano anterior', () => {
    const jan = patientStats([{ status: 'realizada', startsAt: '2026-12-10T13:00:00Z' }], tz, new Date('2027-01-05T15:00:00Z'));
    expect(jan.lastMonth).toBe(1);
  });
});

describe('frequência mensal', () => {
  it('prevê só a primeira ocorrência do dia preferido', () => {
    expect(plannedDates({ frequency: 'mensal', preferredWeekday: 1, anchorDate: null }, '2027-01-01')).toEqual(['2027-01-04']);
  });
});

describe('comandos de bloqueio em linguagem natural (fase 1)', async () => {
  const { parseMatheusCommand } = await import('../intent');
  const today = '2026-12-14'; // segunda
  const ok = (t: string) => {
    const r = parseMatheusCommand(t, today);
    if (!r.ok) throw new Error(`não entendeu: ${t}`);
    return r.command;
  };

  it('aceita pontuação no fim do horário', () => {
    expect(ok('Bloqueie minha agenda amanhã das 14h às 16h.')).toMatchObject({ fromKey: '2026-12-15', startTime: '14:00', endTime: '16:00' });
  });
  it('entende compromisso com hora pontual e supõe 1 hora', () => {
    expect(ok('Tenho compromisso médico quinta-feira às 10h.')).toMatchObject({
      fromKey: '2026-12-17', startTime: '10:00', endTime: '11:00', reason: 'compromisso medico', assumedEnd: true,
    });
  });
  it('entende ausência no dia inteiro', () => {
    expect(ok('Não vou atender na próxima sexta.')).toMatchObject({ fromKey: '2026-12-18', toKey: '2026-12-18', startTime: null });
  });
  it('"próxima segunda" numa segunda é a da semana que vem', () => {
    expect(ok('não vou atender próxima segunda')).toMatchObject({ fromKey: '2026-12-21' });
  });
  it('ignora conversa comum', () => {
    expect(parseMatheusCommand('oi, tudo bem?', today)).toEqual({ ok: false, notCommand: true });
  });
});
