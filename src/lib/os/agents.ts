import 'server-only';
// Agentes de IA no WhatsApp. Motor: API oficial da OpenAI (chave OPENAI_API_KEY da
// platform.openai.com). Ficam desligados até a chave existir e o agente ser ligado em
// Configurações.
//
// Regras de segurança:
// * A mensagem de crise e os comandos do Matheus são tratados antes, sem IA.
// * O agente nunca vê prontuário, notas clínicas nem financeiro: só nome, tipo de
//   contato, datas das próximas sessões e horários livres.
// * Ferramentas não fazem nada sozinhas no modo assistido: a ação fica guardada na
//   pendência e só roda quando alguém aprova. No automático, roda validada pelo servidor.
// * Quando um humano responde na conversa, o agente pausa (human_until).
// * Dados de leads e de pacientes não se misturam: cada agente atende só o público marcado.
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, isStepCount, Output, tool, type ModelMessage, type ToolSet } from 'ai';
import { z } from 'zod';
import { availableSlots } from './booking';
import { audit, getDb, type OsSettings } from './db';
import { normalize } from './intent';
import { formatDateLong, timeInZone, weekdayInZone } from './time';
import { BRAND } from './brand';

export const AGENT_MODELS = [
  { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (recomendado)' },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra (mais econômico)' },
  { id: 'gpt-6-luna', label: 'GPT-6 Luna (o mais barato, respostas simples)' },
  { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra (o mais inteligente, mais caro)' },
] as const;

export const AGENT_TOOLS = [
  { id: 'ver_sessoes', label: 'Consultar as próximas sessões do paciente (só datas)' },
  { id: 'ver_horarios', label: 'Consultar horários livres na agenda' },
  { id: 'pedir_agendamento', label: 'Marcar horário (no assistido, só depois da sua aprovação)' },
  { id: 'transferir', label: 'Transferir para a equipe humana' },
] as const;

export type Agent = {
  id: string;
  slug: string;
  name: string;
  role: 'secretaria' | 'recepcao' | 'prospeccao' | 'assistente';
  enabled: boolean;
  mode: 'assistido' | 'automatico';
  model: string;
  serve_patients: boolean;
  serve_leads: boolean;
  serve_unknown: boolean;
  instructions: string;
  knowledge: string;
  tools: string[];
  handoff_keywords: string[];
  max_auto_replies: number;
  human_pause_hours: number;
  examples?: string;
  active_days?: number[];
  active_from?: string;
  active_to?: string;
  api_key_env?: string | null;
  followup_enabled?: boolean;
  followup_dynamic?: boolean;
  followup_hours?: number[];
  followup_guidance?: string;
  followup_from?: string;
  followup_to?: string;
};

export const AGENT_ROLE_HINT: Record<Agent['role'], string> = {
  secretaria: 'Atende pacientes: confirma, remarca, marca e tira dúvidas administrativas.',
  recepcao: 'Atende números novos: entende o que a pessoa procura e marca a primeira conversa.',
  prospeccao: 'Atende leads: primeiro contato, follow-up e passa para a equipe quando há interesse.',
  assistente: 'Uso interno: responde só ao WhatsApp pessoal cadastrado em Configurações. Mostra agenda, horários livres, pendências e quem não marcou, e prepara bloqueios que só valem com SIM.',
};

/** Chave da OpenAI do agente: a própria (variável indicada) ou a geral OPENAI_API_KEY. */
export function apiKeyFor(agent: Pick<Agent, 'api_key_env'>): string | null {
  const own = agent.api_key_env ? process.env[agent.api_key_env]?.trim() : undefined;
  return own || process.env.OPENAI_API_KEY?.trim() || null;
}

/** O agente está no horário de atuação? */
export function isWithinHours(agent: Pick<Agent, 'active_days' | 'active_from' | 'active_to'>, now: Date, tz: string): boolean {
  const days = agent.active_days ?? [0, 1, 2, 3, 4, 5, 6];
  if (!days.includes(weekdayInZone(now, tz))) return false;
  const t = timeInZone(now, tz);
  const from = agent.active_from ?? '00:00';
  const to = agent.active_to ?? '23:59';
  return from <= to ? t >= from && t <= to : t >= from || t <= to; // aceita faixa que vira a noite
}

export type AgentConversation = {
  id: string;
  channel?: string;
  external_id: string;
  display_name: string | null;
  patient_id: string | null;
  lead_id?: string | null;
  agent_replies?: number | null;
  human_until?: string | null;
};

/** Ação proposta pelo agente. Executada pelo servidor (automático) ou na aprovação (assistido). */
export type AgentBooking = { type: 'agendar'; patientId: string | null; contactName: string | null; phone: string; startsAt: string };

export type AgentResult =
  | { kind: 'nao_atende' }
  | { kind: 'resposta'; agent: Agent; reply: string; booking: AgentBooking | null; transfer: string | null }
  | { kind: 'transferir'; agent: Agent; reason: string }
  | { kind: 'erro'; agent: Agent; error: string };

export function isOpenAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export async function listAgents(): Promise<Agent[] | null> {
  const { data, error } = await getDb().from('os_agents').select('*').order('role');
  if (error) return null; // tabela ainda não criada
  return (data ?? []) as Agent[];
}

export function audienceOf(conv: AgentConversation): 'paciente' | 'lead' | 'contato' {
  return conv.patient_id ? 'paciente' : conv.lead_id ? 'lead' : 'contato';
}

/** Escolhe o agente que atende esta conversa (ou nenhum). */
export function pickAgent(agents: Agent[], conv: AgentConversation, now = new Date(), tz?: string): Agent | null {
  if (conv.human_until && new Date(conv.human_until) > now) return null; // humano conduzindo
  const who = audienceOf(conv);
  return (
    agents.find(
      (a) =>
        a.enabled &&
        a.role !== 'assistente' &&
        (!tz || isWithinHours(a, now, tz)) &&
        ((who === 'paciente' && a.serve_patients) || (who === 'lead' && a.serve_leads) || (who === 'contato' && a.serve_unknown)),
    ) ?? null
  );
}

export function wantsHuman(agent: Agent, text: string): boolean {
  const t = normalize(text);
  return agent.handoff_keywords.some((k) => k.trim() && t.includes(normalize(k)));
}

export function buildSystemPrompt(agent: Agent, conv: AgentConversation, settings: OsSettings, now = new Date()): string {
  const tz = settings.timezone;
  const who = audienceOf(conv);
  const quem = who === 'paciente' ? 'um paciente do consultório' : who === 'lead' ? 'um lead (pessoa interessada, ainda não é paciente)' : 'um contato novo, ainda não identificado';
  return [
    agent.instructions.trim(),
    '',
    '## Informações do consultório',
    agent.knowledge.trim() || '(nenhuma informação cadastrada: não invente; transfira se perguntarem algo que você não sabe)',
    '',
    ...(agent.examples?.trim() ? ['## Exemplos de boas respostas (siga o estilo, não copie dados)', agent.examples.trim(), ''] : []),
    '## Contexto',
    `Agora é ${formatDateLong(now, tz)}, ${timeInZone(now, tz)} (fuso ${tz}).`,
    `Você está falando com ${quem}${conv.display_name ? `, chamado(a) ${conv.display_name.split(' ')[0]}` : ''}.`,
    `Sessões de ${settings.sessionMinutes} minutos.`,
    ...(conv.channel === 'instagram'
      ? ['A conversa é pelo Direct do Instagram. Para marcar horário, convide a pessoa a chamar no WhatsApp do consultório (use o link ou número das informações acima).']
      : []),
    '',
    '## Regras que valem sempre',
    '- Responda em português do Brasil, em no máximo 3 frases curtas, como numa conversa de WhatsApp ou Direct. Sem markdown.',
    `- Nunca dê orientação clínica, diagnóstico ou opinião sobre sintomas. Isso é com o profissional (${BRAND.professional}).`,
    '- Nunca invente horários, valores, endereços ou fatos. Use as ferramentas e as informações acima.',
    '- Para marcar, ofereça no máximo 3 horários reais da ferramenta e só peça o agendamento depois que a pessoa escolher.',
    '- Se a pessoa pedir um humano, estiver insatisfeita, ou o assunto fugir do seu papel, use a ferramenta transferir.',
    '- Se a pessoa disser que não quer mais receber mensagens, agradeça, encerre e transfira com o motivo "parar contato".',
    '- Não diga que é uma IA a menos que perguntem; se perguntarem, diga a verdade.',
  ].join('\n');
}

function fmt(iso: string, tz: string) {
  const d = new Date(iso);
  return `${formatDateLong(d, tz)}, às ${timeInZone(d, tz)}`;
}

/** Roda o agente na conversa. Não envia nada: quem chama decide (assistido x automático). */
export async function runAgent(conv: AgentConversation, settings: OsSettings, lastText: string, now = new Date()): Promise<AgentResult> {
  const agents = await listAgents();
  if (!agents) return { kind: 'nao_atende' };
  const agent = pickAgent(agents, conv, now, settings.timezone);
  if (!agent) return { kind: 'nao_atende' };
  const apiKey = apiKeyFor(agent);
  if (!apiKey) return { kind: 'nao_atende' };

  if (wantsHuman(agent, lastText)) return { kind: 'transferir', agent, reason: 'Pediu para falar com uma pessoa' };
  if ((conv.agent_replies ?? 0) >= agent.max_auto_replies) return { kind: 'transferir', agent, reason: `O agente já respondeu ${agent.max_auto_replies} vezes seguidas` };

  const db = getDb();
  const tz = settings.timezone;
  const { data: history } = await db
    .from('os_messages')
    .select('direction, body, status, created_at')
    .eq('conversation_id', conv.id)
    .neq('status', 'rascunho')
    .order('created_at', { ascending: false })
    .limit(30);
  const messages: ModelMessage[] = (history ?? [])
    .reverse()
    .filter((m) => m.body)
    .map((m) => ({ role: m.direction === 'in' ? 'user' : 'assistant', content: m.body as string }));
  if (!messages.length || messages[messages.length - 1].role !== 'user') messages.push({ role: 'user', content: lastText });

  let booking: AgentBooking | null = null;
  let transfer: string | null = null;
  const used: string[] = [];
  const allowed = new Set(agent.tools);
  const tools: ToolSet = {};

  if (allowed.has('ver_sessoes') && conv.patient_id) {
    tools.ver_sessoes = tool({
      description: 'Lista as próximas sessões marcadas deste paciente (só data e hora).',
      inputSchema: z.object({}),
      execute: async () => {
        used.push('ver_sessoes');
        const { data } = await db
          .from('os_sessions')
          .select('starts_at, status')
          .eq('patient_id', conv.patient_id!)
          .in('status', ['agendada', 'confirmada'])
          .gte('starts_at', now.toISOString())
          .order('starts_at')
          .limit(5);
        return { sessoes: (data ?? []).map((s) => ({ quando: fmt(s.starts_at, tz), status: s.status })) };
      },
    });
  }
  if (allowed.has('ver_horarios')) {
    tools.ver_horarios = tool({
      description: 'Consulta horários livres reais na agenda dos próximos dias. Use antes de oferecer qualquer horário.',
      inputSchema: z.object({ dias: z.number().int().min(1).max(30).default(10).describe('Quantos dias à frente olhar') }),
      execute: async ({ dias }) => {
        used.push('ver_horarios');
        const slots = await availableSlots({ settings, days: dias, now });
        return { horarios: slots.slice(0, 12).map((s) => ({ inicio: s.start.toISOString(), legivel: fmt(s.start.toISOString(), tz) })) };
      },
    });
  }
  if (allowed.has('pedir_agendamento') && (conv.channel ?? 'whatsapp') === 'whatsapp') {
    tools.pedir_agendamento = tool({
      description: 'Registra o horário escolhido pela pessoa. Passe o "inicio" exato de um horário devolvido por ver_horarios.',
      inputSchema: z.object({ inicio: z.string().describe('ISO do início, igual ao de ver_horarios') }),
      execute: async ({ inicio }) => {
        used.push('pedir_agendamento');
        const wanted = new Date(inicio);
        const slots = await availableSlots({ settings, days: 30, now });
        const ok = slots.some((s) => s.start.getTime() === wanted.getTime());
        if (!ok) return { ok: false, motivo: 'Esse horário não está mais livre. Consulte ver_horarios de novo.' };
        booking = { type: 'agendar', patientId: conv.patient_id, contactName: conv.display_name, phone: conv.external_id, startsAt: wanted.toISOString() };
        return { ok: true, registrado: fmt(wanted.toISOString(), tz) };
      },
    });
  }
  if (agent.followup_enabled && agent.followup_dynamic && conv.id !== 'teste') {
    tools.agendar_retorno = tool({
      description:
        'Agenda uma retomada caso a pessoa não responda (ex.: ela disse "me chama semana que vem" ou "vou ver e te falo amanhã"). Use no máximo uma vez por conversa e só quando fizer sentido.',
      inputSchema: z.object({
        quando: z.string().describe('Data e hora ISO 8601 com fuso, no futuro (até 30 dias)'),
        motivo: z.string().max(200).describe('Por que retomar, em poucas palavras'),
      }),
      execute: async ({ quando, motivo }) => {
        used.push('agendar_retorno');
        const due = new Date(quando);
        if (Number.isNaN(due.getTime()) || due <= now || due.getTime() - now.getTime() > 30 * 86400000) {
          return { ok: false, motivo: 'Data inválida: precisa ser no futuro e em até 30 dias.' };
        }
        await db.from('os_followups').update({ status: 'cancelado', result: 'substituido', done_at: now.toISOString() }).eq('conversation_id', conv.id).eq('status', 'agendado');
        const { error } = await db
          .from('os_followups')
          .insert({ conversation_id: conv.id, agent_slug: agent.slug, due_at: due.toISOString(), step: 0, origin: 'agente', reason: motivo.slice(0, 200) });
        return error ? { ok: false, motivo: 'Não foi possível agendar.' } : { ok: true, agendado: fmt(due.toISOString(), tz) };
      },
    });
  }
  if (allowed.has('transferir')) {
    tools.transferir = tool({
      description: 'Passa a conversa para a equipe humana. Depois disso, avise a pessoa com uma frase curta que alguém da equipe vai responder.',
      inputSchema: z.object({ motivo: z.string().max(200) }),
      execute: async ({ motivo }) => {
        used.push('transferir');
        transfer = motivo || 'Transferido pelo agente';
        return { ok: true };
      },
    });
  }

  const started = Date.now();
  try {
    const openai = createOpenAI({ apiKey });
    const result = await generateText({
      model: openai(agent.model),
      system: buildSystemPrompt(agent, conv, settings, now),
      messages,
      tools,
      stopWhen: isStepCount(5),
      maxOutputTokens: 600,
      providerOptions: { openai: { store: false } },
    });
    const reply = result.text.trim();
    await logRun(agent, conv.id, transfer ? 'transferiu' : reply ? (agent.mode === 'automatico' ? 'respondeu' : 'rascunho') : 'silencio', used, {
      input: result.usage?.inputTokens,
      output: result.usage?.outputTokens,
      ms: Date.now() - started,
    });
    if (!reply && transfer) return { kind: 'transferir', agent, reason: transfer };
    if (!reply) return { kind: 'transferir', agent, reason: 'O agente não soube responder' };
    return { kind: 'resposta', agent, reply, booking, transfer };
  } catch (error) {
    const message = (error as Error).message?.slice(0, 300) ?? 'erro';
    await logRun(agent, conv.id, 'erro', used, { ms: Date.now() - started, error: message });
    await audit('secretaria', 'agente_falhou', 'conversa', conv.id, { agente: agent.slug });
    return { kind: 'erro', agent, error: message };
  }
}

async function logRun(
  agent: Agent,
  conversationId: string | null,
  outcome: 'respondeu' | 'rascunho' | 'transferiu' | 'silencio' | 'erro',
  tools: string[],
  extra: { input?: number; output?: number; ms?: number; error?: string },
) {
  await getDb()
    .from('os_agent_runs')
    .insert({
      agent_slug: agent.slug,
      conversation_id: conversationId,
      model: agent.model,
      outcome,
      tools_used: tools,
      input_tokens: extra.input ?? null,
      output_tokens: extra.output ?? null,
      latency_ms: extra.ms ?? null,
      error: extra.error ?? null,
    });
}

/** Teste em Configurações: roda o agente sobre uma mensagem de exemplo, sem conversa real. */
export async function testAgent(agent: Agent, settings: OsSettings, sample: string): Promise<{ ok: boolean; text: string }> {
  const apiKey = apiKeyFor(agent);
  if (!apiKey) return { ok: false, text: agent.api_key_env ? `Falta a variável ${agent.api_key_env} (ou OPENAI_API_KEY) no Vercel.` : 'Falta a OPENAI_API_KEY no Vercel.' };
  try {
    const openai = createOpenAI({ apiKey });
    const fake: AgentConversation = { id: 'teste', external_id: '+550000000000', display_name: 'Teste', patient_id: null, lead_id: agent.serve_leads ? 'teste' : null };
    const r = await generateText({
      model: openai(agent.model),
      system: buildSystemPrompt(agent, fake, settings),
      prompt: sample,
      maxOutputTokens: 400,
      providerOptions: { openai: { store: false } },
    });
    return { ok: true, text: r.text.trim() || '(sem resposta)' };
  } catch (error) {
    return { ok: false, text: (error as Error).message?.slice(0, 300) ?? 'Falhou.' };
  }
}

/** Guarda uma correção feita na aprovação como exemplo do agente (aprendizado). */
export async function learnFromCorrection(agentSlug: string, customerText: string, idealReply: string) {
  const db = getDb();
  const { data } = await db.from('os_agents').select('examples').eq('slug', agentSlug).maybeSingle();
  if (!data) return;
  const block = `Cliente: ${customerText.replace(/\s+/g, ' ').slice(0, 300)}\nResposta ideal: ${idealReply.replace(/\s+/g, ' ').slice(0, 600)}`;
  // Mantém os exemplos mais recentes (até ~6 mil caracteres)
  const merged = [block, ...(data.examples ?? '').split(/\n{2,}/).filter(Boolean)].join('\n\n').slice(0, 6000);
  await db.from('os_agents').update({ examples: merged }).eq('slug', agentSlug);
}

/** Escreve a mensagem de retomada (follow-up) para quem parou de responder. */
export async function writeFollowup(
  agent: Agent,
  conv: AgentConversation,
  settings: OsSettings,
  reason: string | null,
  step: number,
  now = new Date(),
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const apiKey = apiKeyFor(agent);
  if (!apiKey) return { ok: false, error: 'sem_chave_openai' };
  const { data: history } = await getDb()
    .from('os_messages')
    .select('direction, body')
    .eq('conversation_id', conv.id)
    .neq('status', 'rascunho')
    .order('created_at', { ascending: false })
    .limit(20);
  const messages: ModelMessage[] = (history ?? [])
    .reverse()
    .filter((m) => m.body)
    .map((m) => ({ role: m.direction === 'in' ? 'user' : 'assistant', content: m.body as string }));
  messages.push({
    role: 'user',
    content: [
      '[Instrução interna, não é mensagem da pessoa]',
      `A pessoa não respondeu à última mensagem. Esta é a retomada número ${step + 1}.`,
      reason ? `Motivo combinado: ${reason}.` : '',
      agent.followup_guidance?.trim() ? `Orientação da equipe para retomadas: ${agent.followup_guidance.trim()}` : '',
      'Escreva UMA mensagem curta (até 2 frases), gentil, sem pressionar, retomando o assunto de onde parou. Não repita a mensagem anterior. Não invente horários.',
    ]
      .filter(Boolean)
      .join('\n'),
  });
  const started = Date.now();
  try {
    const r = await generateText({
      model: createOpenAI({ apiKey })(agent.model),
      system: buildSystemPrompt(agent, conv, settings, now),
      messages,
      maxOutputTokens: 250,
      providerOptions: { openai: { store: false } },
    });
    const text = r.text.trim();
    await logRun(agent, conv.id, text ? (agent.mode === 'automatico' ? 'respondeu' : 'rascunho') : 'silencio', ['follow_up'], {
      input: r.usage?.inputTokens,
      output: r.usage?.outputTokens,
      ms: Date.now() - started,
    });
    return text ? { ok: true, text } : { ok: false, error: 'sem_texto' };
  } catch (error) {
    const message = (error as Error).message?.slice(0, 300) ?? 'erro';
    await logRun(agent, conv.id, 'erro', ['follow_up'], { ms: Date.now() - started, error: message });
    return { ok: false, error: message };
  }
}

export type BuilderTurn = { role: 'usuario' | 'criador'; content: string };

/**
 * Criador: conversa com a equipe para ajustar as instruções do agente.
 * Devolve a resposta e, quando há mudança, a nova versão completa das instruções (rascunho).
 */
export async function builderChat(
  agent: Agent,
  draft: string,
  history: BuilderTurn[],
  text: string,
): Promise<{ ok: true; reply: string; instructions: string | null } | { ok: false; error: string }> {
  const apiKey = apiKeyFor(agent);
  if (!apiKey) return { ok: false, error: 'Falta a OPENAI_API_KEY no Vercel.' };
  const system = [
    `Você ajuda a equipe de um consultório de psicologia (${BRAND.professional}) a escrever as instruções de um agente de atendimento no WhatsApp chamado "${agent.name}".`,
    `Papel do agente: ${AGENT_ROLE_HINT[agent.role]}`,
    'Converse em português do Brasil, de forma breve e prática. Faça no máximo uma pergunta por vez quando faltar informação.',
    'Quando a equipe pedir uma mudança, devolva em "instrucoes" o texto COMPLETO e atualizado das instruções (não só o trecho). Se não houver mudança, devolva instrucoes vazio.',
    'As instruções devem ser em segunda pessoa ("Você é…"), com tom, o que fazer, o que não fazer e quando passar para a equipe.',
    'Nunca inclua dados de pacientes, diagnósticos ou orientação clínica nas instruções. O agente não pode dar orientação clínica.',
    'Não repita as regras fixas que o sistema já aplica (crise, não inventar horários, transferir quando pedirem humano); foque no jeito de atender.',
    '',
    '## Instruções atuais (rascunho)',
    draft.trim() || '(vazio)',
  ].join('\n');
  const messages: ModelMessage[] = history.slice(-16).map((h) => ({ role: h.role === 'usuario' ? 'user' : 'assistant', content: h.content }));
  messages.push({ role: 'user', content: text });
  try {
    const r = await generateText({
      model: createOpenAI({ apiKey })(agent.model),
      system,
      messages,
      output: Output.object({
        schema: z.object({
          resposta: z.string().describe('O que dizer para a equipe, curto'),
          instrucoes: z.string().describe('Texto completo das novas instruções, ou vazio se não mudou'),
        }),
      }),
      maxOutputTokens: 2500,
      providerOptions: { openai: { store: false } },
    });
    const out = r.output;
    const next = out.instrucoes.trim();
    return { ok: true, reply: out.resposta.trim() || 'Pronto.', instructions: next && next !== draft.trim() ? next.slice(0, 8000) : null };
  } catch (error) {
    return { ok: false, error: (error as Error).message?.slice(0, 300) ?? 'Falhou.' };
  }
}
