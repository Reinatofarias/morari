import { randomBytes } from 'crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanTranscript, deidentify, evolutionSchema, sessionSummarySchema } from '@/lib/os/clinical';
import { decryptClinical, encryptClinical, isClinicalKeyConfigured } from '@/lib/os/clinical-crypto';
import { clinicalToken, isValidClinicalToken } from '@/lib/os/clinical-gate';

const saved = { ...process.env };
beforeEach(() => {
  process.env.CLINICAL_DATA_KEY = randomBytes(32).toString('base64');
  process.env.ADMIN_SESSION_SECRET = 'segredo-de-teste';
});
afterEach(() => {
  process.env = { ...saved };
});

describe('criptografia do prontuário', () => {
  it('cifra e decifra, e o texto cifrado não contém o conteúdo', () => {
    const value = { texto: 'Relata insônia e conflito com a mãe' };
    const enc = encryptClinical(value);
    expect(enc.startsWith('v1:')).toBe(true);
    expect(enc).not.toContain('insônia');
    expect(decryptClinical(enc)).toEqual(value);
    expect(encryptClinical(value)).not.toBe(enc); // IV aleatório
  });

  it('detecta adulteração', () => {
    const enc = encryptClinical({ a: 1 }).split(':');
    enc[3] = Buffer.from('x' + Buffer.from(enc[3], 'base64').toString('latin1').slice(1), 'latin1').toString('base64');
    expect(() => decryptClinical(enc.join(':'))).toThrow();
  });

  it('não abre com outra chave e acusa chave ausente', () => {
    const enc = encryptClinical({ a: 1 });
    process.env.CLINICAL_DATA_KEY = randomBytes(32).toString('base64');
    expect(() => decryptClinical(enc)).toThrow();
    delete process.env.CLINICAL_DATA_KEY;
    expect(isClinicalKeyConfigured()).toBe(false);
    expect(() => encryptClinical({})).toThrow('chave_clinica_ausente');
  });
});

describe('desidentificação antes da IA', () => {
  it('troca nomes conhecidos, telefones, e-mails, CPF e links', () => {
    const t = deidentify(
      'Ana Paula Souza disse que a Carla ligou do (69) 99999-1234. E-mail ana@ex.com, CPF 123.456.789-00, https://x.com/a. Anaconda fica.',
      ['Ana Paula Souza', 'Carla'],
    );
    expect(t).not.toMatch(/\b(Ana|Paula|Souza|Carla)\b|99999|ana@ex|123\.456/);
    expect(t).toContain('[PESSOA]');
    expect(t).toContain('[TELEFONE]');
    expect(t).toContain('[EMAIL]');
    expect(t).toContain('[CPF]');
    expect(t).toContain('[LINK]');
    expect(t).toContain('Anaconda'); // não corta palavras que só começam igual
  });

  it('limpa marcações de tempo de transcrições do Meet', () => {
    const vtt = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Matheus>Como foi a semana?\n\n2\n00:00:05.000 --> 00:00:09.000\n<v Paciente>Difícil.';
    const c = cleanTranscript(vtt);
    expect(c).not.toMatch(/-->|WEBVTT|<v/);
    expect(c).toContain('Como foi a semana?');
    expect(c).toContain('Difícil.');
  });
});

describe('trava do prontuário', () => {
  it('aceita token válido e recusa vencido ou adulterado', () => {
    const now = Date.now();
    const tok = clinicalToken(now + 60_000)!;
    expect(isValidClinicalToken(tok, now)).toBe(true);
    expect(isValidClinicalToken(tok, now + 120_000)).toBe(false);
    expect(isValidClinicalToken(tok.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')), now)).toBe(false);
    expect(isValidClinicalToken(`${now + 999_999}.${tok.split('.')[1]}`, now)).toBe(false);
    expect(isValidClinicalToken(undefined, now)).toBe(false);
  });
});

describe('formato da IA', () => {
  it('exige a separação entre relato, observação, hipótese e sugestão', () => {
    expect(() => sessionSummarySchema.parse({ resumo: 'x' })).toThrow();
    const ok = sessionSummarySchema.parse({
      resumo: 'x',
      relato_paciente: ['relata'],
      observacoes_profissional: [],
      hipoteses_ia: ['Hipótese: ...'],
      sugestoes_intervencao: ['Sugestão: ...'],
      temas: ['ansiedade'],
      pontos_atencao: [],
    });
    expect(ok.temas).toEqual(['ansiedade']);
    expect(() =>
      evolutionSchema.parse({
        temas_recorrentes: [{ texto: 'x', fonte: 'diagnostico' }],
        mudancas_relatadas: [],
        objetivos_trabalhados: [],
        dificuldades_recorrentes: [],
        evolucoes_percebidas: [],
        pontos_investigar: [],
        sugestoes_ferramentas: [],
        observacao_geral: '',
      }),
    ).toThrow();
  });
});
