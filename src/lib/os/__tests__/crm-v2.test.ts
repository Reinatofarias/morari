import { describe, expect, it } from 'vitest';
import { chanceOf, columnTotals, findDuplicates, isTemperature, phoneKey } from '../crm';
import { resolvePeriod } from '../period';
import { followupWindowOpen, nextFollowupDue } from '../followup';

const TZ = 'America/Fortaleza';

describe('crm: temperatura, chance e duplicados', () => {
  it('valida temperaturas', () => {
    expect(isTemperature('decidido')).toBe(true);
    expect(isTemperature('morno')).toBe(false);
  });
  it('chance do lead vence a da etapa', () => {
    expect(chanceOf({ probability: 70 }, { probability: 20 })).toBe(70);
    expect(chanceOf({ probability: null }, { probability: 20 })).toBe(20);
  });
  it('soma total e previsão ponderada', () => {
    const t = columnTotals(
      [
        { value: 1000, probability: 50 },
        { value: 2000, probability: null },
      ],
      { probability: 10 },
    );
    expect(t.total).toBe(3000);
    expect(t.weighted).toBe(700);
  });
  it('telefone ignora +55 e o 9 extra', () => {
    expect(phoneKey('+55 (85) 98888-7777')).toBe(phoneKey('8588887777'));
  });
  it('agrupa duplicados por telefone ou e-mail, o mais antigo primeiro', () => {
    const groups = findDuplicates([
      { id: 'b', name: 'B', phone: '85 98888-7777', email: null, created_at: '2026-12-02' },
      { id: 'a', name: 'A', phone: '+5585988887777', email: 'x@y.com', created_at: '2026-12-01' },
      { id: 'c', name: 'C', phone: null, email: 'X@Y.com ', created_at: '2026-12-03' },
      { id: 'd', name: 'D', phone: '11999990000', email: null, created_at: '2026-12-04' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('barra de período', () => {
  const now = new Date('2026-12-16T15:00:00Z'); // 12h em Fortaleza
  it('hoje e ontem no fuso do consultório', () => {
    const p = resolvePeriod({ p: 'hoje' }, TZ, now);
    expect(p.fromKey).toBe('2026-12-16');
    expect(p.from.toISOString()).toBe('2026-12-16T03:00:00.000Z');
    expect(resolvePeriod({ p: 'ontem' }, TZ, now).fromKey).toBe('2026-12-15');
  });
  it('período escolhido e padrão inválido', () => {
    const p = resolvePeriod({ p: 'custom', de: '2026-12-01', ate: '2026-12-10' }, TZ, now);
    expect([p.key, p.fromKey, p.toKey]).toEqual(['custom', '2026-12-01', '2026-12-10']);
    expect(resolvePeriod({ p: 'xyz' }, TZ, now).key).toBe('30d');
  });
});

describe('follow-up', () => {
  const now = new Date('2026-12-16T15:00:00Z');
  const conv = {
    last_message_at: '2026-12-15T12:00:00Z',
    last_inbound_at: '2026-12-15T11:00:00Z',
    needs_reply: false,
    archived: false,
    human_until: null,
  };
  it('agenda a primeira retomada depois do intervalo', () => {
    const r = nextFollowupDue(conv, [24, 72], [], now);
    expect(r?.step).toBe(0);
    expect(r?.due.toISOString()).toBe('2026-12-16T12:00:00.000Z');
  });
  it('não agenda se a última fala é da pessoa, se a equipe deve resposta ou se já há uma pendente', () => {
    expect(nextFollowupDue({ ...conv, last_inbound_at: '2026-12-15T13:00:00Z' }, [24], [], now)).toBeNull();
    expect(nextFollowupDue({ ...conv, needs_reply: true }, [24], [], now)).toBeNull();
    expect(nextFollowupDue(conv, [24], [{ status: 'agendado', created_at: '2026-12-15T12:00:00Z', done_at: null }], now)).toBeNull();
  });
  it('segue a sequência e para no fim', () => {
    const sent = [{ status: 'enviado', created_at: '2026-12-16T12:00:00Z', done_at: '2026-12-16T12:00:00Z' }];
    const r = nextFollowupDue({ ...conv, last_message_at: '2026-12-16T12:00:00Z' }, [24, 72], sent, now);
    expect(r?.step).toBe(1);
    expect(r?.due.toISOString()).toBe('2026-12-19T12:00:00.000Z');
    expect(nextFollowupDue(conv, [24], sent, now)).toBeNull();
  });
  it('respeita a janela de envio', () => {
    expect(followupWindowOpen({ followup_from: '09:00', followup_to: '19:00' }, now, TZ)).toBe(true);
    expect(followupWindowOpen({ followup_from: '13:00', followup_to: '19:00' }, now, TZ)).toBe(false);
  });
});
