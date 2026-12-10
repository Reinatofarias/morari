import { describe, expect, it } from 'vitest';
import { computeSlots } from '../availability';
import { computeInvoice, parseMoneyToCents, type PriceRule } from '../finance';
import { classifyPatientMessage, parseMatheusCommand } from '../intent';
import { plannedDates } from '../recurrence';
import { addDaysToKey, dateKeyInZone, timeInZone, wallTimeToUtc } from '../time';

const TZ = 'America/Porto_Velho'; // UTC-4, sem horário de verão

describe('fuso', () => {
  it('converte hora de parede de Rondônia para UTC e volta', () => {
    const utc = wallTimeToUtc('2027-01-11', '09:00', TZ);
    expect(utc.toISOString()).toBe('2027-01-11T13:00:00.000Z');
    expect(timeInZone(utc, TZ)).toBe('09:00');
    expect(dateKeyInZone(new Date('2027-01-12T02:30:00Z'), TZ)).toBe('2027-01-11');
  });
});

describe('disponibilidade', () => {
  const base = {
    timeZone: TZ,
    fromKey: '2027-01-11', // segunda
    days: 1,
    workHours: [{ weekday: 1, start: '08:00', end: '12:00' }],
    sessionMinutes: 50,
    bufferMinutes: 10,
    minNoticeMinutes: 0,
    now: new Date('2027-01-01T00:00:00Z'),
  };

  it('gera horários a cada sessão + intervalo dentro da jornada', () => {
    const slots = computeSlots({ ...base, busy: [] });
    expect(slots.map((s) => timeInZone(s.start, TZ))).toEqual(['08:00', '09:00', '10:00', '11:00']);
  });

  it('tira o que está ocupado, inclusive pelo Google', () => {
    const busy = [{ start: wallTimeToUtc('2027-01-11', '09:30', TZ), end: wallTimeToUtc('2027-01-11', '10:15', TZ) }];
    const slots = computeSlots({ ...base, busy });
    expect(slots.map((s) => timeInZone(s.start, TZ))).toEqual(['08:00', '11:00']);
  });

  it('respeita a antecedência mínima', () => {
    const now = wallTimeToUtc('2027-01-11', '08:30', TZ);
    const slots = computeSlots({ ...base, now, minNoticeMinutes: 60, busy: [] });
    expect(slots.map((s) => timeInZone(s.start, TZ))).toEqual(['10:00', '11:00']);
  });

  it('não oferece nada fora da jornada', () => {
    const slots = computeSlots({ ...base, fromKey: '2027-01-10', busy: [] }); // domingo
    expect(slots).toEqual([]);
  });
});

describe('recorrência', () => {
  // Janeiro de 2027: quintas são 7, 14, 21 e 28
  it('semanal pega todas as quintas', () => {
    expect(plannedDates({ frequency: 'semanal', preferredWeekday: 4, anchorDate: null }, '2027-01-01')).toEqual([
      '2027-01-07', '2027-01-14', '2027-01-21', '2027-01-28',
    ]);
  });
  it('2x ao mês pega a 1ª e a 3ª', () => {
    expect(plannedDates({ frequency: '2x_mes', preferredWeekday: 4, anchorDate: null }, '2027-01-01')).toEqual([
      '2027-01-07', '2027-01-21',
    ]);
  });
  it('quinzenal segue a data de referência e atravessa meses', () => {
    expect(plannedDates({ frequency: 'quinzenal', preferredWeekday: 4, anchorDate: '2026-12-31' }, '2027-01-01')).toEqual([
      '2027-01-14', '2027-01-28',
    ]);
  });
  it('4x ao mês limita a quatro mesmo em mês com cinco', () => {
    // Abril de 2027 tem cinco quintas (1, 8, 15, 22, 29)
    expect(plannedDates({ frequency: '4x_mes', preferredWeekday: 4, anchorDate: null }, '2027-04-01')).toHaveLength(4);
    expect(plannedDates({ frequency: 'semanal', preferredWeekday: 4, anchorDate: null }, '2027-04-01')).toHaveLength(5);
  });
  it('avulso não gera nada', () => {
    expect(plannedDates({ frequency: 'avulso', preferredWeekday: 4, anchorDate: null }, '2027-01-01')).toEqual([]);
  });
});

describe('financeiro', () => {
  const avulso: PriceRule[] = [
    { billingMode: 'avulso', amountCents: 25000, sessionsIncluded: null, extraSessionCents: null, chargeNoShow: false, validFrom: '2026-01-01', validTo: '2027-01-14' },
    { billingMode: 'avulso', amountCents: 30000, sessionsIncluded: null, extraSessionCents: null, chargeNoShow: false, validFrom: '2027-01-15', validTo: null },
  ];

  it('avulso cobra cada sessão realizada pelo preço da data dela', () => {
    const r = computeInvoice(
      '2027-01-01',
      [
        { id: '1', dateKey: '2027-01-07', status: 'realizada' },
        { id: '2', dateKey: '2027-01-14', status: 'falta' },
        { id: '3', dateKey: '2027-01-21', status: 'realizada' },
        { id: '4', dateKey: '2027-01-28', status: 'cancelada' },
      ],
      avulso,
      '2027-02-01',
    );
    expect(r.totalCents).toBe(55000);
    expect(r.counts).toEqual({ realizadas: 2, faltas: 1, canceladas: 1, pendentes: 0 });
    expect(r.pendencies).toEqual([]);
  });

  it('assinatura cobra o plano e as excedentes', () => {
    const plan: PriceRule[] = [
      { billingMode: 'assinatura', amountCents: 80000, sessionsIncluded: 4, extraSessionCents: 22000, chargeNoShow: false, validFrom: '2026-01-01', validTo: null },
    ];
    const sessions = ['03', '07', '14', '21', '28'].map((d, i) => ({ id: String(i), dateKey: `2027-01-${d}`, status: 'realizada' as const }));
    const r = computeInvoice('2027-01-01', sessions, plan, '2027-02-01');
    expect(r.totalCents).toBe(102000);
  });

  it('aponta sessão passada sem registro como pendência', () => {
    const r = computeInvoice('2027-01-01', [{ id: '1', dateKey: '2027-01-07', status: 'agendada' }], avulso, '2027-01-10');
    expect(r.counts.pendentes).toBe(1);
    expect(r.pendencies[0]).toMatch(/não foram marcadas/);
  });

  it('lê valores em reais', () => {
    expect(parseMoneyToCents('R$ 1.250,50')).toBe(125050);
    expect(parseMoneyToCents('300')).toBe(30000);
    expect(parseMoneyToCents('abc')).toBeNull();
  });
});

describe('mensagens de pacientes', () => {
  it.each([
    ['Sim, confirmo', 'confirmar'],
    ['ok!', 'confirmar'],
    ['Preciso remarcar a sessão de quinta', 'remarcar'],
    ['não vou poder ir amanhã', 'remarcar'],
    ['quero cancelar', 'cancelar'],
    ['2', 'escolha'],
    ['a primeira', 'escolha'],
    ['não', 'negar'],
    ['qual o valor da sessão?', 'desconhecido'],
    ['não aguento mais viver assim', 'crise'],
  ])('"%s" → %s', (text, kind) => {
    expect(classifyPatientMessage(text).kind).toBe(kind);
  });
});

describe('comandos do Matheus', () => {
  const today = '2027-01-11'; // segunda

  it('bloqueia sexta das 14h às 16h', () => {
    const r = parseMatheusCommand('Bloqueia sexta das 14h às 16h', today);
    expect(r).toEqual({ ok: true, command: { kind: 'bloquear', fromKey: '2027-01-15', toKey: '2027-01-15', startTime: '14:00', endTime: '16:00', reason: null } });
  });

  it('entende "das 14 às 16" sem o h', () => {
    const r = parseMatheusCommand('trava quinta das 14 às 16', today);
    expect(r.ok && r.command.startTime).toBe('14:00');
    expect(r.ok && r.command.fromKey).toBe('2027-01-14');
  });

  it('bloqueia um período de dias inteiros com motivo', () => {
    const r = parseMatheusCommand('trava minha agenda de 20/01 a 27/01 porque vou viajar', today);
    expect(r).toEqual({ ok: true, command: { kind: 'bloquear', fromKey: '2027-01-20', toKey: '2027-01-27', startTime: null, endTime: null, reason: 'vou viajar' } });
  });

  it('entende amanhã à tarde', () => {
    const r = parseMatheusCommand('bloqueia amanhã à tarde', today);
    expect(r.ok && r.command).toMatchObject({ fromKey: addDaysToKey(today, 1), startTime: '12:00', endTime: '18:00' });
  });

  it('pergunta o dia quando falta', () => {
    const r = parseMatheusCommand('bloqueia das 14h às 16h', today);
    expect(r.ok).toBe(false);
    expect('question' in r && r.question).toMatch(/Qual dia/);
  });

  it('ignora o que não é comando', () => {
    expect(parseMatheusCommand('bom dia', today)).toEqual({ ok: false, notCommand: true });
  });
});
