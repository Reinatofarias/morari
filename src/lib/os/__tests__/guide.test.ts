import { describe, expect, it } from 'vitest';
import { chapterForPath, GUIDE, isOnStepPath, nextPosition, previousPosition, type GuidePosition } from '../guide';

describe('guia do OS', () => {
  it('percorre o guia inteiro, para no fim e volta pelo mesmo caminho', () => {
    const total = GUIDE.reduce((n, c) => n + c.steps.length, 0);
    let p: GuidePosition | null = { chapter: GUIDE[0].id, step: 0, all: true };
    const seen: GuidePosition[] = [];
    while (p) {
      seen.push(p);
      p = nextPosition(p);
    }
    expect(seen).toHaveLength(total);
    expect(previousPosition(seen[0])).toBeNull();
    for (let i = 1; i < seen.length; i++) expect(previousPosition(seen[i])).toEqual(seen[i - 1]);
  });

  it('um capítulo sozinho termina no próprio capítulo', () => {
    const c = GUIDE.find((x) => x.id === 'hoje')!;
    expect(nextPosition({ chapter: 'hoje', step: c.steps.length - 1, all: false })).toBeNull();
    expect(previousPosition({ chapter: 'hoje', step: 0, all: false })).toBeNull();
  });

  it('acha o capítulo da tela aberta', () => {
    expect(chapterForPath('/')).toBe('hoje');
    expect(chapterForPath('/pacientes/123/prontuario')).toBe('pacientes');
    expect(chapterForPath('/configuracoes')).toBe('configuracoes');
    expect(chapterForPath('/configuracoes/agentes')).toBe('agentes');
    expect(chapterForPath('/ajuda')).toBeNull();
  });

  it('reconhece a tela do passo, com e sem aba', () => {
    expect(isOnStepPath('/os', '/os', '?ok=Feito')).toBe(true);
    expect(isOnStepPath('/os/leads', '/os/leads', '?aba=metricas')).toBe(false);
    expect(isOnStepPath('/os/leads?aba=metricas', '/os/leads', '?aba=metricas&p=30d')).toBe(true);
    expect(isOnStepPath('/os/leads?aba=metricas', '/os/leads', '')).toBe(false);
    expect(isOnStepPath('/os/agenda', '/os/agenda/sessao/1', '')).toBe(false);
  });
});
