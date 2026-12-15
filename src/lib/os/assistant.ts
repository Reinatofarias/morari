import 'server-only';
// Assistente do profissional: conversa só com o número pessoal cadastrado em
// Configurações (o "orquestrador"), pelo número do consultório. Entende pedidos em
// linguagem livre com o motor da OpenAI. Tudo que altera a agenda pede um SIM antes.
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, isStepCount, tool, type ModelMessage, type ToolSet } from 'ai';
import { z } from 'zod';
import { apiKeyFor, listAgents, type Agent } from './agents';
import { availableSlots, createBlock } from './booking';
import { BRAND } from './brand';
import { getDb, type OsSettings } from './db';
import { addDaysToKey, dateKeyInZone, formatDateLong, timeInZone, wallTimeToUtc } from './time';

export type PendingBlock = { pending: 'assistente_bloqueio'; startsAt: string; endsAt: string; reason: string | null; expiresAt: string };

const FREQ_PER_MONTH: Record<string, number> = { semanal: 4, '4x_mes': 4, quinzenal: 2, '2x_mes': 2, mensal: 1 };

export async function assistantAgent(): Promise<Agent | null> {
  const agents = await listAgents();
  const a = agents?.find((x) => x.role === 'assistente' && x.enabled) ?? null;
  return a && apiKeyFor(a) ? a : null;
}

/** Executa o bloqueio que o profissional confirmou com SIM. */
export async function confirmPendingBlock(p: PendingBlock): Promise<string> {
  const r = await createBlock(new Date(p.startsAt), new Date(p.endsAt), p.reason, 'comando');
  return r.conflicts > 0
    ? `Bloqueado. ${r.conflicts} sessão(ões) caíram nesse período e estão na sua lista para remarcar.`
    : 'Bloqueado. Nenhuma sessão foi afetada.';
}

/** Responde ao profissional. Devolve o texto e, se for o caso, um bloqueio aguardando SIM. */
export async function runAssistant(
  agent: Agent,
  conversationId: string,
  settings: OsSettings,
  now = new Date(),
): Promise<{ reply: string; pending: PendingBlock | null }> {
  const db = getDb();
  const tz = settings.timezone;
  const fmt = (d: Date) => `${formatDateLong(d, tz)}, ${timeInZone(d, tz)}`;
  const { data: history } = await db
    .from('os_messages')
    .select('direction, body')
    .eq('conversation_id', conversationId)
    .neq('status', 'rascunho')
    .order('created_at', { ascending: false })
    .limit(16);
  const messages: ModelMessage[] = (history ?? [])
    .reverse()
    .filter((m) => m.body)
    .map((m) => ({ role: m.direction === 'in' ? 'user' : 'assistant', content: m.body as string }));

  let pending: PendingBlock | null = null;
  const todayKey = dateKeyInZone(now, tz);

  const tools: ToolSet = {
    ver_agenda: tool({
      description: 'Lista as sessões de um dia (nome do paciente, horário e status).',
      inputSchema: z.object({ dia: z.string().describe('Data AAAA-MM-DD') }),
      execute: async ({ dia }) => {
        const from = wallTimeToUtc(dia, '00:00', tz);
        const to = wallTimeToUtc(addDaysToKey(dia, 1), '00:00', tz);
        const { data } = await db
          .from('os_sessions')
          .select('starts_at, status, contact_name, os_patients(name)')
          .gte('starts_at', from.toISOString())
          .lt('starts_at', to.toISOString())
          .in('status', ['agendada', 'confirmada', 'realizada', 'falta'])
          .order('starts_at');
        return {
          sessoes: (data ?? []).map((s) => ({
            hora: timeInZone(new Date(s.starts_at), tz),
            quem: (s.os_patients as { name?: string } | null)?.name ?? s.contact_name ?? 'Contato',
            status: s.status,
          })),
        };
      },
    }),
    ver_horarios: tool({
      description: 'Horários livres reais na agenda nos próximos dias.',
      inputSchema: z.object({ dias: z.number().int().min(1).max(30).default(7) }),
      execute: async ({ dias }) => {
        const slots = await availableSlots({ settings, days: dias, now });
        return { horarios: slots.slice(0, 20).map((s) => fmt(s.start)) };
      },
    }),
    quem_nao_marcou: tool({
      description: 'Pacientes ativos com frequência combinada que ainda não têm todas as sessões do mês marcadas.',
      inputSchema: z.object({}),
      execute: async () => {
        const monthKey = todayKey.slice(0, 8) + '01';
        const from = wallTimeToUtc(monthKey, '00:00', tz);
        const to = wallTimeToUtc(addDaysToKey(monthKey, 32).slice(0, 8) + '01', '00:00', tz);
        const { data: plans } = await db.from('os_care_plans').select('patient_id, frequency, os_patients(name, status)').eq('active', true);
        const { data: sessions } = await db
          .from('os_sessions')
          .select('patient_id')
          .gte('starts_at', from.toISOString())
          .lt('starts_at', to.toISOString())
          .in('status', ['agendada', 'confirmada', 'realizada', 'falta']);
        const count = new Map<string, number>();
        for (const s of sessions ?? []) if (s.patient_id) count.set(s.patient_id, (count.get(s.patient_id) ?? 0) + 1);
        const faltando = (plans ?? [])
          .filter((p) => (p.os_patients as { status?: string } | null)?.status === 'ativo' && FREQ_PER_MONTH[p.frequency])
          .map((p) => ({
            nome: (p.os_patients as { name?: string } | null)?.name ?? 'Paciente',
            frequencia: p.frequency,
            marcadas: count.get(p.patient_id) ?? 0,
            esperado: FREQ_PER_MONTH[p.frequency],
          }))
          .filter((p) => p.marcadas < p.esperado);
        return { faltando };
      },
    }),
    pendencias: tool({
      description: 'Pendências abertas que precisam da equipe.',
      inputSchema: z.object({}),
      execute: async () => {
        const { data } = await db.from('os_tasks').select('title, priority, created_at').eq('status', 'aberta').order('created_at', { ascending: false }).limit(15);
        return { pendencias: (data ?? []).map((t) => `${t.priority === 'urgente' ? '[URGENTE] ' : ''}${t.title}`) };
      },
    }),
    propor_bloqueio: tool({
      description: 'Prepara um bloqueio de agenda. NÃO executa: o profissional precisa responder SIM. Use horários no fuso do consultório.',
      inputSchema: z.object({
        dia_inicio: z.string().describe('AAAA-MM-DD'),
        hora_inicio: z.string().describe('HH:MM, ou 00:00 para dia inteiro'),
        dia_fim: z.string().describe('AAAA-MM-DD'),
        hora_fim: z.string().describe('HH:MM, ou 23:59 para dia inteiro'),
        motivo: z.string().max(120).optional(),
      }),
      execute: async ({ dia_inicio, hora_inicio, dia_fim, hora_fim, motivo }) => {
        const start = wallTimeToUtc(dia_inicio, hora_inicio, tz);
        const end = hora_fim === '23:59' ? wallTimeToUtc(addDaysToKey(dia_fim, 1), '00:00', tz) : wallTimeToUtc(dia_fim, hora_fim, tz);
        if (!(end > start)) return { ok: false, motivo: 'O fim precisa ser depois do início.' };
        const { data: hit } = await db
          .from('os_sessions')
          .select('starts_at, os_patients(name), contact_name')
          .lt('starts_at', end.toISOString())
          .gt('ends_at', start.toISOString())
          .in('status', ['agendada', 'confirmada']);
        pending = {
          pending: 'assistente_bloqueio',
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          reason: motivo ?? null,
          expiresAt: new Date(now.getTime() + 30 * 60000).toISOString(),
        };
        return {
          ok: true,
          periodo: `${fmt(start)} até ${fmt(end)}`,
          sessoes_afetadas: (hit ?? []).map((s) => `${fmt(new Date(s.starts_at))} – ${(s.os_patients as { name?: string } | null)?.name ?? s.contact_name ?? 'Contato'}`),
          instrucao: 'Mostre o período e as sessões afetadas e peça para responder SIM para confirmar.',
        };
      },
    }),
  };

  const system = [
    agent.instructions.trim(),
    '',
    `Você conversa com ${BRAND.professional}, pelo WhatsApp. Agora é ${fmt(now)} (hoje é ${todayKey}, fuso ${tz}).`,
    'Responda curto, em português, sem markdown. Use as ferramentas para qualquer dado; nunca invente.',
    'Bloqueios só com propor_bloqueio, e só valem depois que ele responder SIM.',
    'Mensagens que começam com 🎤 vieram de áudio transcrito: comece dizendo em uma frase o que você entendeu.',
    'Você não tem acesso a prontuário nem a anotações clínicas.',
  ].join('\n');

  const openai = createOpenAI({ apiKey: apiKeyFor(agent)! });
  const r = await generateText({
    model: openai(agent.model),
    system,
    messages,
    tools,
    stopWhen: isStepCount(5),
    maxOutputTokens: 700,
    providerOptions: { openai: { store: false } },
  });
  await db.from('os_agent_runs').insert({
    agent_slug: agent.slug,
    conversation_id: conversationId,
    model: agent.model,
    outcome: 'respondeu',
    input_tokens: r.usage?.inputTokens ?? null,
    output_tokens: r.usage?.outputTokens ?? null,
  });
  return { reply: r.text.trim() || 'Não entendi. Pode repetir de outro jeito?', pending };
}
