import { describe, expect, it } from 'vitest';
import { layout } from '@/components/os/WeekGrid';

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 14, h, m));
const piece = (key: string, tone: 'agendada' | 'google' | 'bloqueio', h: number, dur = 1) => ({
  item: { key, start: at(h), end: at(h + dur), label: key, tone },
  top: h * 56,
  height: dur * 56,
});

describe('layout da grade semanal', () => {
  it('esconde o espelho do Google de uma sessão no mesmo horário', () => {
    const out = layout([piece('sessao', 'agendada', 10), piece('g1', 'google', 10)]);
    expect(out.map((p) => p.item.key)).toEqual(['sessao']);
    expect(out[0]).toMatchObject({ lane: 0, lanes: 1 });
  });

  it('mantém compromisso pessoal do Google em outro horário', () => {
    const out = layout([piece('sessao', 'agendada', 10), piece('g1', 'google', 14)]);
    expect(out).toHaveLength(2);
    expect(out.every((p) => p.lanes === 1)).toBe(true);
  });

  it('coloca sessões sobrepostas lado a lado', () => {
    const out = layout([piece('a', 'agendada', 10, 2), piece('b', 'agendada', 11)]);
    expect(out.map((p) => [p.item.key, p.lane, p.lanes])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ]);
  });
});
