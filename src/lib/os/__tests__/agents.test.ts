import { afterEach, describe, expect, it } from 'vitest';
import { apiKeyFor, buildSystemPrompt, isWithinHours, pickAgent, wantsHuman, type Agent } from '@/lib/os/agents';
import type { OsSettings } from '@/lib/os/db';

const base: Agent = {
  id: '1',
  slug: 'secretaria',
  name: 'Secretária',
  role: 'secretaria',
  enabled: true,
  mode: 'assistido',
  model: 'gpt-6.2-sol',
  serve_patients: true,
  serve_leads: false,
  serve_unknown: false,
  instructions: 'Seja gentil.',
  knowledge: 'Sessão: R$ 200, 50 minutos.',
  tools: ['ver_horarios'],
  handoff_keywords: ['humano', 'falar com o Matheus'],
  max_auto_replies: 8,
  human_pause_hours: 12,
};
const agents: Agent[] = [
  base,
  { ...base, id: '2', slug: 'recepcao', name: 'Recepção', role: 'recepcao', serve_patients: false, serve_unknown: true },
  { ...base, id: '3', slug: 'prospeccao', name: 'Prospecção', role: 'prospeccao', serve_patients: false, serve_leads: true, enabled: false },
  { ...base, id: '4', slug: 'assistente', name: 'Assistente', role: 'assistente', serve_patients: true, serve_leads: true, serve_unknown: true },
];
const conv = { id: 'c', external_id: '+5569999990000', display_name: 'Ana Souza', patient_id: null as string | null, lead_id: null as string | null };
const settings = { timezone: 'America/Porto_Velho', sessionMinutes: 50 } as OsSettings;

describe('Agentes: quem atende', () => {
  it('paciente vai para a Secretária, contato novo para a Recepção', () => {
    expect(pickAgent(agents, { ...conv, patient_id: 'p1' })?.slug).toBe('secretaria');
    expect(pickAgent(agents, conv)?.slug).toBe('recepcao');
  });
  it('agente desligado não atende e o Assistente nunca atende contatos', () => {
    expect(pickAgent(agents, { ...conv, lead_id: 'l1' })).toBeNull();
    expect(pickAgent([agents[3]], conv)).toBeNull();
  });
  it('pausa quando um humano está conduzindo', () => {
    const now = new Date('2026-12-15T15:00:00Z');
    expect(pickAgent(agents, { ...conv, patient_id: 'p1', human_until: '2026-12-15T18:00:00Z' }, now)).toBeNull();
    expect(pickAgent(agents, { ...conv, patient_id: 'p1', human_until: '2026-12-15T10:00:00Z' }, now)?.slug).toBe('secretaria');
  });
  it('respeita o horário de atuação (inclusive faixa que vira a noite)', () => {
    const tz = 'America/Sao_Paulo';
    const day = { active_days: [1, 2, 3, 4, 5], active_from: '08:00', active_to: '18:00' };
    expect(isWithinHours(day, new Date('2026-12-15T13:00:00Z'), tz)).toBe(true); // terça 10h
    expect(isWithinHours(day, new Date('2026-12-15T23:00:00Z'), tz)).toBe(false); // terça 20h
    expect(isWithinHours(day, new Date('2026-12-13T13:00:00Z'), tz)).toBe(false); // domingo
    const night = { active_from: '18:00', active_to: '08:00' };
    expect(isWithinHours(night, new Date('2026-12-15T23:00:00Z'), tz)).toBe(true);
    expect(isWithinHours(night, new Date('2026-12-15T15:00:00Z'), tz)).toBe(false);
  });
});

describe('Agentes: regras', () => {
  it('palavras de passagem ignoram acento e maiúsculas', () => {
    expect(wantsHuman(base, 'Quero FALAR com o matheus, por favor')).toBe(true);
    expect(wantsHuman(base, 'Qual o valor?')).toBe(false);
  });
  it('prompt traz informações, exemplos e as regras fixas, sem dado clínico', () => {
    const p = buildSystemPrompt({ ...base, examples: 'Cliente: oi\nResposta ideal: Olá!' }, { ...conv, patient_id: 'p1' }, settings, new Date('2026-12-15T15:00:00Z'));
    expect(p).toContain('R$ 200');
    expect(p).toContain('Resposta ideal: Olá!');
    expect(p).toContain('Nunca dê orientação clínica');
    expect(p).toContain('um paciente do consultório');
    expect(p).toContain('chamado(a) Ana');
  });
});

describe('Agentes: chave da OpenAI', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  it('usa a chave própria do agente e cai na geral', () => {
    process.env.OPENAI_API_KEY = 'geral';
    process.env.OPENAI_API_KEY_PROSPECCAO = 'propria';
    expect(apiKeyFor({ api_key_env: 'OPENAI_API_KEY_PROSPECCAO' })).toBe('propria');
    expect(apiKeyFor({ api_key_env: 'OPENAI_API_KEY_OUTRA' })).toBe('geral');
    delete process.env.OPENAI_API_KEY;
    expect(apiKeyFor({ api_key_env: null })).toBeNull();
  });
});
