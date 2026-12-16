import { cancelFollowupsOnInbound } from './followup';
import { sendPush } from '@/lib/os/push';
// Secretária administrativa pelo WhatsApp.
//
// Regras:
// * Ações são determinísticas. O texto do paciente só é classificado (intent.ts);
//   o servidor valida identidade, sessão, horário e estado antes de agir.
// * Modo assistido: a secretária prepara a resposta e a ação, e o Matheus aprova.
//   Modo automático: executa e responde na hora. A mensagem de crise sai sempre.
// * Ela só cuida da administração. Qualquer assunto clínico vai para o Matheus.
import { randomUUID } from 'crypto';
import { availableSlots, bookSession, BookingError, createBlock, rescheduleSession, setSessionStatus } from './booking';
import { audit, claimWebhookEvent, createTask, getDb, loadSettings, toE164, type OsSettings } from './db';
import { classifyPatientMessage, parseMatheusCommand, type PatientIntent } from './intent';
import { addDaysToKey, dateKeyInZone, formatDateLong, timeInZone, wallTimeToUtc, weekdayInZone } from './time';
import { isWindowOpen, sendTemplate, sendText, TEMPLATES, type InboundMessage } from './whatsapp';
import { learnFromCorrection, runAgent, type AgentBooking } from './agents';
import { assistantAgent, confirmPendingBlock, runAssistant, type PendingBlock } from './assistant';
import { transcribeWhatsappAudio } from './transcribe';
import { fetchProfilePicture } from './evolution';

// ---------------------------------------------------------------------------
// Ações (serializáveis, guardadas na pendência quando precisam de aprovação)
// ---------------------------------------------------------------------------
export type SecretaryAction =
  | { type: 'nenhuma' }
  | { type: 'confirmar'; sessionId: string }
  | { type: 'aceitar_propostas'; sessionIds: string[] }
  | { type: 'remarcar'; sessionId: string; startsAt: string }
  | { type: 'cancelar'; sessionId: string }
  | AgentBooking
  | { type: 'modelo'; phone: string; template: string; params: string[]; body: string; patientId: string | null; sessionId: string | null };

type ConversationState =
  | { pending?: undefined }
  | { pending: 'opcoes'; sessionId: string; options: string[]; expiresAt: string }
  | { pending: 'qual_sessao'; sessionIds: string[]; expiresAt: string }
  | { pending: 'confirmar_cancelamento'; sessionId: string; expiresAt: string };

export type Conversation = {
  id: string;
  channel?: string;
  external_id: string;
  display_name: string | null;
  patient_id: string | null;
  secretary_enabled: boolean;
  state: ConversationState;
  last_inbound_at: string | null;
  lead_id?: string | null;
  agent_replies?: number | null;
  human_until?: string | null;
};

function fmt(iso: string, tz: string) {
  const d = new Date(iso);
  return `${formatDateLong(d, tz)}, às ${timeInZone(d, tz)}`;
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------

/** Registra e envia uma mensagem. Fora da janela de 24h, texto livre não sai. */
export async function deliverMessage(conversationId: string, body: string, author: 'matheus' | 'secretaria', messageId?: string, agentSlug?: string) {
  const db = getDb();
  const { data: conv } = await db.from('os_conversations').select('external_id, last_inbound_at, channel').eq('id', conversationId).single();
  if (!conv) throw new Error('conversa_nao_encontrada');

  let id = messageId;
  if (!id) {
    const { data } = await db
      .from('os_messages')
      .insert({ conversation_id: conversationId, direction: 'out', author, body, status: 'pendente', ...(agentSlug ? { agent_slug: agentSlug } : {}) })
      .select('id')
      .single();
    id = data!.id as string;
  }

  if (conv.channel === 'instagram') {
    // Instagram: só dentro de 24h da última mensagem da pessoa
    const open = conv.last_inbound_at && Date.now() - new Date(conv.last_inbound_at).getTime() < 24 * 3600000 - 5 * 60000;
    if (!open) {
      await db.from('os_messages').update({ status: 'falhou', error: 'fora_da_janela_24h' }).eq('id', id);
      return { ok: false as const, error: 'No Instagram só dá para responder até 24h depois da última mensagem da pessoa.' };
    }
    const { igSendText } = await import('./instagram');
    const ig = await igSendText(conv.external_id, body);
    if (ig.ok) {
      await db.from('os_messages').update({ status: 'enviada', external_id: ig.externalId, send_attempts: 1 }).eq('id', id);
      await db.from('os_conversations').update({ last_message_at: new Date().toISOString(), needs_reply: false }).eq('id', conversationId);
      await setPreview(conversationId, body);
      return { ok: true as const };
    }
    await db.from('os_messages').update({ status: 'falhou', error: ig.error, send_attempts: 1 }).eq('id', id);
    return { ok: false as const, error: ig.error };
  }
  if (conv.channel !== 'whatsapp') {
    await db.from('os_messages').update({ status: 'falhou', error: 'canal_sem_envio_automatico' }).eq('id', id);
    return { ok: false as const, error: 'Este canal ainda não envia pelo OS.' };
  }
  if (!isWindowOpen(conv.last_inbound_at)) {
    await db.from('os_messages').update({ status: 'falhou', error: 'fora_da_janela_24h' }).eq('id', id);
    return { ok: false as const, error: 'A janela de 24h do WhatsApp está fechada. Use um modelo aprovado.' };
  }
  const res = await sendText(conv.external_id, body);
  if (res.ok) {
    await db.from('os_messages').update({ status: 'enviada', external_id: res.externalId, send_attempts: 1 }).eq('id', id);
    await db.from('os_conversations').update({ last_message_at: new Date().toISOString(), needs_reply: false }).eq('id', conversationId);
    await setPreview(conversationId, body);
    return { ok: true as const };
  }
  await db.from('os_messages').update({ status: 'falhou', error: res.error, send_attempts: 1 }).eq('id', id);
  await createTask({
    kind: 'falha_envio',
    title: 'Uma mensagem não foi enviada',
    detail: res.error,
    conversationId,
    messageId: id,
    dedupeKey: `falha:${id}`,
  });
  return { ok: false as const, error: res.error };
}

/** Guarda na conversa uma mensagem enviada por modelo (cria a conversa se preciso). */
async function recordOutbound(phone: string, patientId: string | null, body: string, externalId: string, actor: 'secretaria' | 'matheus') {
  const db = getDb();
  let { data: conv } = await db.from('os_conversations').select('id').eq('channel', 'whatsapp').eq('external_id', phone).maybeSingle();
  if (!conv) {
    const { data: patient } = patientId ? await db.from('os_patients').select('name').eq('id', patientId).single() : { data: null };
    const created = await db
      .from('os_conversations')
      .insert({ channel: 'whatsapp', external_id: phone, patient_id: patientId, display_name: patient?.name ?? null })
      .select('id')
      .single();
    conv = created.data;
  }
  if (!conv) return;
  await db.from('os_messages').insert({
    conversation_id: conv.id,
    direction: 'out',
    author: actor,
    body,
    status: 'enviada',
    external_id: externalId,
  });
  await db.from('os_conversations').update({ last_message_at: new Date().toISOString() }).eq('id', conv.id);
}

// ---------------------------------------------------------------------------
// Execução das ações
// ---------------------------------------------------------------------------

export async function executeAction(action: SecretaryAction, actor: 'secretaria' | 'matheus'): Promise<void> {
  switch (action.type) {
    case 'nenhuma':
      return;
    case 'modelo': {
      const res = await sendTemplate(action.phone, action.template, action.params);
      if (!res.ok) throw new Error(res.error);
      await recordOutbound(action.phone, action.patientId, action.body, res.externalId, actor);
      if (action.sessionId) await getDb().from('os_sessions').update({ reminder_sent_at: new Date().toISOString() }).eq('id', action.sessionId);
      return;
    }
    case 'confirmar':
      await setSessionStatus(action.sessionId, 'confirmada', actor);
      return;
    case 'agendar':
      // Revalida o horário na hora de gravar (o agente só sugeriu)
      await bookSession({
        startsAt: new Date(action.startsAt),
        idempotencyKey: `agente:${action.phone}:${action.startsAt}`,
        source: 'secretaria',
        patientId: action.patientId,
        contactName: action.patientId ? null : action.contactName,
        contactWhatsapp: action.phone,
        status: 'agendada',
      });
      return;
    case 'cancelar':
      await setSessionStatus(action.sessionId, 'cancelada', actor, 'pedido do paciente');
      return;
    case 'remarcar':
      await rescheduleSession(action.sessionId, new Date(action.startsAt), actor, `remarcar:${action.sessionId}:${action.startsAt}`);
      return;
    case 'aceitar_propostas': {
      const db = getDb();
      const { data } = await db.from('os_sessions').select('*').in('id', action.sessionIds).eq('status', 'proposta');
      for (const p of data ?? []) {
        // Revalida e reserva de verdade; a proposta vira a sessão
        await bookSession({
          startsAt: new Date(p.starts_at),
          minutes: Math.round((new Date(p.ends_at).getTime() - new Date(p.starts_at).getTime()) / 60000),
          idempotencyKey: `proposta:${p.id}`,
          source: 'secretaria',
          patientId: p.patient_id,
          status: 'confirmada',
        });
        await db.from('os_sessions').update({ status: 'cancelada', cancel_reason: 'proposta_aceita' }).eq('id', p.id);
      }
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Decisão
// ---------------------------------------------------------------------------

type Decision = { reply: string | null; action: SecretaryAction; state: ConversationState; task?: Parameters<typeof createTask>[0] };

async function upcomingSessions(patientId: string | null, phone: string) {
  const db = getDb();
  let q = db
    .from('os_sessions')
    .select('id, starts_at, ends_at, status, patient_id')
    .in('status', ['agendada', 'confirmada'])
    .gte('starts_at', new Date().toISOString())
    .order('starts_at')
    .limit(5);
  q = patientId ? q.eq('patient_id', patientId) : q.eq('contact_whatsapp', phone);
  const { data } = await q;
  return data ?? [];
}

async function rescheduleOptions(sessionId: string, settings: OsSettings): Promise<string[]> {
  const db = getDb();
  const { data: s } = await db.from('os_sessions').select('starts_at').eq('id', sessionId).single();
  const original = s ? new Date(s.starts_at) : new Date();
  const slots = await availableSlots({ settings, days: 14, ignoreSessionId: sessionId });
  // Prefere o mesmo dia da semana e horário próximo; depois, os mais cedo
  const wd = weekdayInZone(original, settings.timezone);
  const minutesOf = (d: Date) => Number(timeInZone(d, settings.timezone).slice(0, 2)) * 60 + Number(timeInZone(d, settings.timezone).slice(3));
  const target = minutesOf(original);
  const sorted = [...slots].sort((a, b) => {
    const sa = (weekdayInZone(a.start, settings.timezone) === wd ? 0 : 1000) + Math.abs(minutesOf(a.start) - target) / 10;
    const sb = (weekdayInZone(b.start, settings.timezone) === wd ? 0 : 1000) + Math.abs(minutesOf(b.start) - target) / 10;
    return sa - sb || a.start.getTime() - b.start.getTime();
  });
  const picked: string[] = [];
  for (const slot of sorted) {
    if (picked.every((p) => dateKeyInZone(new Date(p), settings.timezone) !== slot.dateKey)) picked.push(slot.start.toISOString());
    if (picked.length === 2) break;
  }
  return picked.sort();
}

function mentionsSession(text: string, startsAt: string, tz: string) {
  const t = text.toLowerCase();
  const names = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const d = new Date(startsAt);
  return t.includes(names[weekdayInZone(d, tz)]) || t.includes(`dia ${Number(dateKeyInZone(d, tz).slice(8))}`);
}

async function decide(conv: Conversation, text: string, intent: PatientIntent, settings: OsSettings): Promise<Decision> {
  const tz = settings.timezone;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + settings.proposalValidHours * 3600000).toISOString();
  const name = conv.display_name?.split(' ')[0] ?? '';
  const state = conv.state ?? {};
  const stateValid = state.pending && 'expiresAt' in state && new Date(state.expiresAt) > now;

  // 1. Resposta a uma pergunta em aberto
  if (state.pending === 'opcoes') {
    if (!stateValid) {
      if (intent.kind === 'escolha' || intent.kind === 'confirmar') {
        const options = await rescheduleOptions(state.sessionId, settings);
        if (options.length === 0) return noReply(conv, 'Opções de remarcação expiraram e não há horários livres em 14 dias');
        return {
          reply: `Essas opções expiraram e sua sessão original continua marcada. Os horários livres agora são:\n${options.map((o, i) => `${i + 1}. ${fmt(o, tz)}`).join('\n')}\nResponda com o número.`,
          action: { type: 'nenhuma' },
          state: { pending: 'opcoes', sessionId: state.sessionId, options, expiresAt },
        };
      }
    } else if (intent.kind === 'escolha' && intent.option >= 1 && intent.option <= state.options.length) {
      const chosen = state.options[intent.option - 1];
      return {
        reply: `Combinado. Sua sessão foi remarcada para ${fmt(chosen, tz)}.`,
        action: { type: 'remarcar', sessionId: state.sessionId, startsAt: chosen },
        state: {},
      };
    } else if (intent.kind === 'negar') {
      return {
        reply: 'Sem problema. Sua sessão continua no horário original. Vou avisar o Matheus para combinar outro horário com você.',
        action: { type: 'nenhuma' },
        state: {},
        task: { kind: 'remarcar', title: `${conv.display_name ?? 'Paciente'} quer remarcar, mas nenhuma opção serviu`, conversationId: conv.id, patientId: conv.patient_id },
      };
    }
  }
  if (state.pending === 'confirmar_cancelamento' && stateValid) {
    if (intent.kind === 'confirmar') {
      return { reply: 'Sua sessão foi cancelada. Quando quiser marcar de novo, é só me chamar.', action: { type: 'cancelar', sessionId: state.sessionId }, state: {} };
    }
    if (intent.kind === 'negar') {
      return { reply: 'Certo, sua sessão continua marcada.', action: { type: 'nenhuma' }, state: {} };
    }
  }
  if (state.pending === 'qual_sessao' && stateValid && intent.kind === 'escolha') {
    const sessionId = state.sessionIds[intent.option - 1];
    if (sessionId) return offerOptions(conv, sessionId, settings, expiresAt);
  }

  // 2. Pedidos novos
  const upcoming = await upcomingSessions(conv.patient_id, conv.external_id);

  if (intent.kind === 'remarcar' || intent.kind === 'cancelar') {
    if (upcoming.length === 0) return noReply(conv, 'Pediu para remarcar/cancelar, mas não há sessão futura marcada');
    const mentioned = upcoming.filter((s) => mentionsSession(text, s.starts_at, tz));
    const target = mentioned.length === 1 ? mentioned[0] : upcoming.length === 1 ? upcoming[0] : null;
    if (!target) {
      const list = upcoming.slice(0, 3);
      return {
        reply: `Qual sessão você quer ${intent.kind === 'cancelar' ? 'cancelar' : 'remarcar'}?\n${list.map((s, i) => `${i + 1}. ${fmt(s.starts_at, tz)}`).join('\n')}\nResponda com o número.`,
        action: { type: 'nenhuma' },
        state: { pending: 'qual_sessao', sessionIds: list.map((s) => s.id), expiresAt },
      };
    }
    if (intent.kind === 'cancelar') {
      return {
        reply: `Confirma o cancelamento da sessão de ${fmt(target.starts_at, tz)}? Responda SIM para cancelar.`,
        action: { type: 'nenhuma' },
        state: { pending: 'confirmar_cancelamento', sessionId: target.id, expiresAt },
      };
    }
    return offerOptions(conv, target.id, settings, expiresAt);
  }

  if (intent.kind === 'confirmar') {
    // Aceite de propostas do mês
    const { data: proposals } = await getDb()
      .from('os_sessions')
      .select('id, starts_at')
      .eq('status', 'proposta')
      .eq('patient_id', conv.patient_id ?? '00000000-0000-0000-0000-000000000000')
      .gt('proposal_expires_at', now.toISOString())
      .order('starts_at');
    if (proposals && proposals.length > 0) {
      return {
        reply: `Perfeito${name ? `, ${name}` : ''}. Ficaram marcadas:\n${proposals.map((p) => `• ${fmt(p.starts_at, tz)}`).join('\n')}`,
        action: { type: 'aceitar_propostas', sessionIds: proposals.map((p) => p.id) },
        state: {},
      };
    }
    const next = upcoming.find((s) => s.status === 'agendada');
    if (next) {
      return { reply: `Confirmado. Até ${fmt(next.starts_at, tz)}.`, action: { type: 'confirmar', sessionId: next.id }, state: {} };
    }
  }

  return noReply(conv, null);
}

async function offerOptions(conv: Conversation, sessionId: string, settings: OsSettings, expiresAt: string): Promise<Decision> {
  const options = await rescheduleOptions(sessionId, settings);
  if (options.length === 0) return noReply(conv, 'Quer remarcar, mas não há horários livres nos próximos 14 dias');
  return {
    reply: `Sua sessão atual continua marcada até você escolher. Posso remarcar para:\n${options
      .map((o, i) => `${i + 1}. ${fmt(o, settings.timezone)}`)
      .join('\n')}\nResponda com o número da opção.`,
    action: { type: 'nenhuma' },
    state: { pending: 'opcoes', sessionId, options, expiresAt },
  };
}

function noReply(conv: Conversation, why: string | null): Decision {
  return {
    reply: null,
    action: { type: 'nenhuma' },
    state: {},
    task: {
      kind: 'fora_do_fluxo',
      title: `${conv.display_name ?? conv.external_id} precisa de você`,
      detail: why ?? 'A mensagem saiu do fluxo da secretária. Responda pela conversa.',
      conversationId: conv.id,
      patientId: conv.patient_id,
    },
  };
}

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------

async function findOrCreateConversation(msg: InboundMessage): Promise<Conversation> {
  const db = getDb();
  const phone = toE164(msg.from)!;
  const { data: existing } = await db.from('os_conversations').select('*').eq('channel', 'whatsapp').eq('external_id', phone).maybeSingle();
  if (existing) return existing as Conversation;
  const { data: patient } = await db.from('os_patients').select('id, name').eq('whatsapp', phone).maybeSingle();
  // Lead do CRM com o mesmo telefone (guardado com ou sem o +)
  const { data: lead } = patient
    ? { data: null }
    : await db.from('crm_leads').select('id, name').in('phone', [phone, phone.replace(/^\+/, '')]).limit(1).maybeSingle();
  const { data, error } = await db
    .from('os_conversations')
    .insert({
      channel: 'whatsapp',
      external_id: phone,
      display_name: patient?.name ?? lead?.name ?? msg.name,
      patient_id: patient?.id ?? null,
      lead_id: lead?.id ?? null,
    })
    .select('*')
    .single();
  if (data) {
    // Foto do perfil (Evolution). Opcional: falha em silêncio.
    const avatar = await fetchProfilePicture(phone).catch(() => null);
    if (avatar) await db.from('os_conversations').update({ avatar_url: avatar }).eq('id', data.id);
  }
  if (error) {
    // Corrida com outra entrega do mesmo contato
    const { data: again } = await db.from('os_conversations').select('*').eq('channel', 'whatsapp').eq('external_id', phone).single();
    return again as Conversation;
  }
  return data as Conversation;
}

/** Processa uma mensagem recebida. Idempotente pelo ID da mensagem do WhatsApp. */
async function transcribePatients(): Promise<boolean> {
  const { data } = await getDb().from('os_settings').select('*').eq('id', 1).single();
  return data?.transcribe_patient_audio === true;
}

export async function handleInbound(inbound: InboundMessage): Promise<void> {
  let msg = inbound;
  if (!(await claimWebhookEvent('whatsapp', msg.externalId))) return; // já processada
  const db = getDb();
  const settings = await loadSettings(db);
  const conv = await findOrCreateConversation(msg);
  // Áudio: do profissional, sempre transcrito; de pacientes/contatos, só com a opção ligada
  const fromPro = Boolean(settings.matheusWhatsapp && toE164(settings.matheusWhatsapp) === toE164(msg.from));
  let transcribed = false;
  if (msg.type === 'audio' && !msg.text && (fromPro || (await transcribePatients()))) {
    const text = await transcribeWhatsappAudio(msg.externalId, { context: fromPro ? 'profissional' : 'paciente' });
    if (text) {
      msg = { ...msg, text };
      transcribed = true;
    }
  }
  const body = transcribed ? `🎤 ${msg.text}` : msg.text || (msg.type === 'audio' ? '[áudio]' : `[${msg.type}]`);

  const { data: saved } = await db
    .from('os_messages')
    .insert({
      conversation_id: conv.id,
      direction: 'in',
      author: 'contato',
      body,
      media_type: msg.type === 'text' ? null : msg.type,
      status: 'recebida',
      external_id: msg.externalId,
      created_at: msg.timestamp.toISOString(),
    })
    .select('id')
    .single();
  const { data: fresh } = await db.from('os_conversations').select('unread_count').eq('id', conv.id).single();
  await db
    .from('os_conversations')
    .update({
      last_inbound_at: msg.timestamp.toISOString(),
      last_message_at: msg.timestamp.toISOString(),
      unread_count: (fresh?.unread_count ?? 0) + 1,
      needs_reply: true,
    })
    .eq('id', conv.id);
  conv.last_inbound_at = msg.timestamp.toISOString();
  await cancelFollowupsOnInbound(conv.id).catch(() => null);
  await setPreview(conv.id, body);
  await sendPush('mensagens', { title: 'Nova mensagem no WhatsApp', body: 'Toque para abrir Conversas.', url: `/os/conversas?c=${conv.id}`, tag: `conversa-${conv.id}` });

  // Comando do próprio Matheus
  if (fromPro) {
    if (msg.text) await handleCommand(conv, msg.text, settings, transcribed);
    return;
  }

  if (!conv.secretary_enabled || settings.secretaryMode === 'desligado' || !msg.text) {
    if (!msg.text && msg.type === 'audio') {
      await createTask({ kind: 'fora_do_fluxo', title: `${conv.display_name ?? conv.external_id} mandou um áudio`, conversationId: conv.id, patientId: conv.patient_id });
    }
    return;
  }

  const intent = classifyPatientMessage(msg.text);

  // Crise: mensagem fixa sai sempre, e o Matheus é avisado como urgente
  if (intent.kind === 'crise') {
    await deliverMessage(conv.id, settings.crisisMessage, 'secretaria');
    await createTask({
      kind: 'crise',
      title: `URGENTE: ${conv.display_name ?? conv.external_id} pode estar em crise`,
      detail: 'A secretária enviou a mensagem de apoio com CVV 188 e SAMU 192. Fale com a pessoa agora.',
      priority: 'urgente',
      conversationId: conv.id,
      patientId: conv.patient_id,
      messageId: saved?.id,
    });
    await db.from('os_conversations').update({ secretary_enabled: false, state: {} }).eq('id', conv.id);
    await audit('secretaria', 'crise_detectada', 'conversa', conv.id);
    return;
  }

  const decision = await decide(conv, msg.text, intent, settings);
  await db.from('os_conversations').update({ state: decision.state }).eq('id', conv.id);
  // Fora dos fluxos fixos de agenda: o agente de IA (se ligado) atende
  if (!decision.reply && (await tryAgent(conv, msg.text, settings))) return;
  if (decision.task) await createTask(decision.task);
  if (!decision.reply) return;

  if (settings.secretaryMode === 'automatico') {
    try {
      await executeAction(decision.action, 'secretaria');
      await deliverMessage(conv.id, decision.reply, 'secretaria');
      await audit('secretaria', `executou_${decision.action.type}`, 'conversa', conv.id);
    } catch (err) {
      const reason = err instanceof BookingError ? err.message : (err as Error).message;
      await createTask({
        kind: 'remarcar',
        title: `A secretária não conseguiu concluir: ${decision.action.type}`,
        detail: reason,
        conversationId: conv.id,
        patientId: conv.patient_id,
      });
    }
    return;
  }

  // Modo assistido: rascunho + pendência com a ação, executada só na aprovação
  const { data: draft } = await db
    .from('os_messages')
    .insert({ conversation_id: conv.id, direction: 'out', author: 'secretaria', body: decision.reply, status: 'rascunho' })
    .select('id')
    .single();
  await db.from('os_tasks').insert({
    kind: 'aprovar_mensagem',
    title: `Aprovar resposta para ${conv.display_name ?? conv.external_id}`,
    detail: decision.reply,
    conversation_id: conv.id,
    patient_id: conv.patient_id,
    message_id: draft?.id,
    payload: decision.action,
  });
}

/** Trecho da última mensagem para a lista de conversas. Ignora se a coluna ainda não existir. */
async function setPreview(conversationId: string, body: string) {
  await getDb().from('os_conversations').update({ last_preview: body.slice(0, 140) }).eq('id', conversationId);
}

/** Passa a conversa para a equipe: o agente pausa e vira pendência. */
async function handoff(conv: Conversation, pauseHours: number, reason: string, agentName: string) {
  const until = new Date(Date.now() + Math.max(pauseHours, 1) * 3600000).toISOString();
  await getDb().from('os_conversations').update({ human_until: until, agent_replies: 0, needs_reply: true }).eq('id', conv.id);
  await createTask({
    kind: 'fora_do_fluxo',
    title: `${conv.display_name ?? conv.external_id} precisa de você`,
    detail: `${agentName} passou a conversa para a equipe: ${reason}`,
    conversationId: conv.id,
    patientId: conv.patient_id,
  });
}

/** Tenta atender com o agente de IA. Devolve true se o agente cuidou da mensagem. */
export async function tryAgent(conv: Conversation, text: string, settings: OsSettings): Promise<boolean> {
  const r = await runAgent(conv, settings, text);
  if (r.kind === 'nao_atende') return false;
  const db = getDb();
  if (r.kind === 'erro') {
    await createTask({
      kind: 'fora_do_fluxo',
      title: `${conv.display_name ?? conv.external_id} precisa de você`,
      detail: `O agente ${r.agent.name} não conseguiu responder (${r.error}). Responda pela conversa.`,
      conversationId: conv.id,
      patientId: conv.patient_id,
    });
    return true;
  }
  if (r.kind === 'transferir') {
    if (r.agent.mode === 'automatico') {
      await deliverMessage(conv.id, 'Vou pedir para alguém da equipe continuar com você por aqui, tudo bem? Já já te respondem.', 'secretaria', undefined, r.agent.slug).catch(() => null);
    }
    await handoff(conv, r.agent.human_pause_hours, r.reason, r.agent.name);
    return true;
  }

  const action: SecretaryAction = r.booking ?? { type: 'nenhuma' };
  await db.from('os_conversations').update({ agent_slug: r.agent.slug, agent_replies: (conv.agent_replies ?? 0) + 1 }).eq('id', conv.id);
  if (r.agent.mode === 'automatico') {
    try {
      await executeAction(action, 'secretaria');
    } catch (err) {
      const reason = err instanceof BookingError ? err.message : (err as Error).message;
      await handoff(conv, r.agent.human_pause_hours, `não conseguiu marcar o horário (${reason})`, r.agent.name);
      return true;
    }
    await deliverMessage(conv.id, r.reply, 'secretaria', undefined, r.agent.slug);
    await audit('secretaria', `agente_${r.agent.slug}_respondeu`, 'conversa', conv.id, { acao: action.type });
  } else {
    const { data: draft } = await db
      .from('os_messages')
      .insert({ conversation_id: conv.id, direction: 'out', author: 'secretaria', body: r.reply, status: 'rascunho', agent_slug: r.agent.slug })
      .select('id')
      .single();
    await db.from('os_tasks').insert({
      kind: 'aprovar_mensagem',
      title: `Aprovar resposta de ${r.agent.name} para ${conv.display_name ?? conv.external_id}`,
      detail: r.reply,
      conversation_id: conv.id,
      patient_id: conv.patient_id,
      message_id: draft?.id,
      payload: action,
    });
  }
  if (r.transfer) await handoff(conv, r.agent.human_pause_hours, r.transfer, r.agent.name);
  return true;
}

async function handleCommand(conv: Conversation, text: string, settings: OsSettings, fromAudio = false) {
  const todayKey = dateKeyInZone(new Date(), settings.timezone);
  const db = getDb();
  // Confirmação de um bloqueio proposto pelo assistente
  const st = conv.state as unknown as PendingBlock | { pending?: undefined };
  if (st?.pending === 'assistente_bloqueio') {
    await db.from('os_conversations').update({ state: {} }).eq('id', conv.id);
    const intent = classifyPatientMessage(text);
    if (new Date(st.expiresAt) > new Date() && intent.kind === 'confirmar') {
      await deliverMessage(conv.id, await confirmPendingBlock(st), 'secretaria');
      await db.from('os_conversations').update({ needs_reply: false, unread_count: 0 }).eq('id', conv.id);
      return;
    }
    if (intent.kind === 'negar') {
      await deliverMessage(conv.id, 'Certo, não bloqueei nada.', 'secretaria');
      return;
    }
  }
  const parsed = parseMatheusCommand(text, todayKey);
  if ('notCommand' in parsed) {
    // Frase livre: o Assistente (OpenAI) responde, se estiver ligado
    const agent = await assistantAgent();
    if (!agent) return;
    try {
      const r = await runAssistant(agent, conv.id, settings);
      if (r.pending) await db.from('os_conversations').update({ state: r.pending }).eq('id', conv.id);
      await deliverMessage(conv.id, r.reply, 'secretaria', undefined, agent.slug);
      await db.from('os_conversations').update({ needs_reply: false, unread_count: 0 }).eq('id', conv.id);
    } catch (error) {
      await deliverMessage(conv.id, 'Não consegui responder agora. Tente de novo em instantes.', 'secretaria');
      console.error('[os-assistente] falhou', (error as Error).message);
    }
    return;
  }
  if (!parsed.ok) {
    await deliverMessage(conv.id, parsed.question, 'secretaria');
    return;
  }
  const c = parsed.command;
  const tz = settings.timezone;
  if (fromAudio) {
    // Veio de áudio: confirma o que entendeu antes de mexer na agenda
    const startsAt = wallTimeToUtc(c.fromKey, c.startTime ?? '00:00', tz);
    const endsAt = c.startTime && c.endTime ? wallTimeToUtc(c.toKey, c.endTime, tz) : wallTimeToUtc(addDaysToKey(c.toKey, 1), '00:00', tz);
    const pending: PendingBlock = { pending: 'assistente_bloqueio', startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), reason: c.reason, expiresAt: new Date(Date.now() + 30 * 60000).toISOString() };
    await db.from('os_conversations').update({ state: pending }).eq('id', conv.id);
    const p = c.fromKey === c.toKey ? c.fromKey.split('-').reverse().join('/') : `${c.fromKey.split('-').reverse().join('/')} a ${c.toKey.split('-').reverse().join('/')}`;
    await deliverMessage(conv.id, `Entendi: bloquear ${p}${c.startTime ? ` das ${c.startTime} às ${c.endTime}` : ' (dia inteiro)'}. Confirma? Responda SIM.`, 'secretaria');
    return;
  }
  let total = 0;
  if (c.startTime && c.endTime) {
    for (let key = c.fromKey; key <= c.toKey; key = addDaysToKey(key, 1)) {
      const r = await createBlock(wallTimeToUtc(key, c.startTime, tz), wallTimeToUtc(key, c.endTime, tz), c.reason, 'comando');
      total += r.conflicts;
    }
  } else {
    const r = await createBlock(wallTimeToUtc(c.fromKey, '00:00', tz), wallTimeToUtc(addDaysToKey(c.toKey, 1), '00:00', tz), c.reason, 'comando');
    total += r.conflicts;
  }
  const period = c.fromKey === c.toKey ? c.fromKey.split('-').reverse().join('/') : `${c.fromKey.split('-').reverse().join('/')} a ${c.toKey.split('-').reverse().join('/')}`;
  const hours = c.startTime ? ` das ${c.startTime} às ${c.endTime}` : ' (dia inteiro)';
  await deliverMessage(
    conv.id,
    `Bloqueado: ${period}${hours}.${total > 0 ? ` ${total} sessão(ões) caíram nesse período e estão na sua lista para remarcar.` : ' Nenhuma sessão foi afetada.'}`,
    'secretaria',
  );
  await getDb().from('os_conversations').update({ needs_reply: false, unread_count: 0 }).eq('id', conv.id);
}

// ---------------------------------------------------------------------------
// Fluxo proativo: propostas do mês e lembretes
// ---------------------------------------------------------------------------

/** Aprova uma pendência da secretária: executa a ação e envia a resposta. */
export async function approveTask(taskId: string, editedReply?: string) {
  const db = getDb();
  const { data: task } = await db.from('os_tasks').select('*').eq('id', taskId).single();
  if (!task || task.status !== 'aberta') throw new Error('pendencia_nao_encontrada');
  if (task.payload) await executeAction(task.payload as SecretaryAction, 'matheus');
  if (task.message_id && task.conversation_id) {
    if (editedReply) {
      const { data: draft } = await db.from('os_messages').select('body, agent_slug, created_at').eq('id', task.message_id).single();
      await db.from('os_messages').update({ body: editedReply }).eq('id', task.message_id);
      // Correção de um rascunho do agente vira exemplo para ele aprender o seu jeito
      if (draft?.agent_slug && draft.body.trim() !== editedReply.trim()) {
        const { data: last } = await db
          .from('os_messages')
          .select('body')
          .eq('conversation_id', task.conversation_id)
          .eq('direction', 'in')
          .lt('created_at', draft.created_at)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (last?.body) await learnFromCorrection(draft.agent_slug, last.body, editedReply);
      }
    }
    const { data: msg } = await db.from('os_messages').select('body').eq('id', task.message_id).single();
    const res = await deliverMessage(task.conversation_id, msg?.body ?? '', 'secretaria', task.message_id);
    if (!res.ok) throw new Error(res.error);
  }
  await db.from('os_tasks').update({ status: 'resolvida', resolved_at: new Date().toISOString() }).eq('id', taskId);
  await audit('matheus', 'aprovou', 'pendencia', taskId, { tipo: task.kind });
}

/** Envia os lembretes de sessões próximas (modelo aprovado, fora da janela de 24h). */
export async function sendReminders(): Promise<{ sent: number; drafted: number }> {
  const db = getDb();
  const settings = await loadSettings(db);
  if (settings.secretaryMode === 'desligado') return { sent: 0, drafted: 0 };
  const until = new Date(Date.now() + settings.reminderHoursBefore * 3600000).toISOString();
  const { data: sessions } = await db
    .from('os_sessions')
    .select('id, starts_at, patient_id, contact_name, contact_whatsapp, os_patients(name, whatsapp, whatsapp_consent)')
    .eq('status', 'agendada')
    .is('reminder_sent_at', null)
    .gte('starts_at', new Date().toISOString())
    .lte('starts_at', until);

  let sent = 0;
  let drafted = 0;
  for (const s of sessions ?? []) {
    const patient = (Array.isArray(s.os_patients) ? s.os_patients[0] : s.os_patients) as { name: string; whatsapp: string | null; whatsapp_consent: boolean } | null;
    const phone = toE164(patient?.whatsapp ?? s.contact_whatsapp);
    if (!phone || (patient && !patient.whatsapp_consent)) continue;
    const firstName = (patient?.name ?? s.contact_name ?? '').split(' ')[0];
    const when = fmt(s.starts_at, settings.timezone);

    const body = TEMPLATES.lembrete_sessao.body.replace('{{1}}', firstName).replace('{{2}}', when);
    const action: SecretaryAction = {
      type: 'modelo',
      phone,
      template: TEMPLATES.lembrete_sessao.name,
      params: [firstName, when],
      body,
      patientId: s.patient_id,
      sessionId: s.id,
    };
    if (settings.secretaryMode === 'assistido') {
      await db.from('os_tasks').upsert(
        {
          kind: 'aprovar_mensagem',
          title: `Lembrete para ${firstName}: ${when}`,
          detail: body,
          session_id: s.id,
          patient_id: s.patient_id,
          dedupe_key: `lembrete:${s.id}`,
          payload: action,
        },
        { onConflict: 'dedupe_key', ignoreDuplicates: true },
      );
      drafted++;
      continue;
    }
    try {
      await executeAction(action, 'secretaria');
      sent++;
    } catch (err) {
      const res = { error: (err as Error).message };
      await createTask({ kind: 'falha_envio', title: `Lembrete não enviado para ${firstName}`, detail: res.error, sessionId: s.id, dedupeKey: `lembrete_falha:${s.id}` });
    }
  }
  return { sent, drafted };
}

/** Gera as propostas do mês para um paciente e prepara a mensagem. */
export async function proposeMonth(patientId: string, competence: string, plannedKeys: string[], preferredTime: string) {
  const db = getDb();
  const settings = await loadSettings(db);
  const tz = settings.timezone;
  const slots = await availableSlots({ settings, fromKey: competence, days: 42 });
  const created: { id: string; starts_at: string }[] = [];
  const missing: string[] = [];
  const expires = new Date(Date.now() + settings.proposalValidHours * 3600000).toISOString();

  for (const key of plannedKeys) {
    const sameDay = slots.filter((s) => s.dateKey === key);
    const wanted = wallTimeToUtc(key, preferredTime, tz).getTime();
    const best = sameDay.sort((a, b) => Math.abs(a.start.getTime() - wanted) - Math.abs(b.start.getTime() - wanted))[0];
    if (!best || best.start < new Date()) {
      missing.push(key);
      continue;
    }
    const { data } = await db
      .from('os_sessions')
      .insert({
        patient_id: patientId,
        starts_at: best.start.toISOString(),
        ends_at: best.end.toISOString(),
        status: 'proposta',
        proposal_expires_at: expires,
        source: 'secretaria',
        idempotency_key: `proposta:${patientId}:${best.start.toISOString()}`,
      })
      .select('id, starts_at')
      .single();
    if (data) created.push(data);
  }

  const { data: patient } = await db.from('os_patients').select('name, whatsapp').eq('id', patientId).single();
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${competence}T12:00:00Z`));
  const list = created.map((c, i) => `${i + 1}. ${fmt(c.starts_at, tz)}`).join('; ');
  const phone = toE164(patient?.whatsapp);
  if (created.length > 0 && patient && phone) {
    const firstName = patient.name.split(' ')[0];
    const body = TEMPLATES.proposta_horarios.body.replace('{{1}}', firstName).replace('{{2}}', month).replace('{{3}}', list);
    const action: SecretaryAction = {
      type: 'modelo',
      phone,
      template: TEMPLATES.proposta_horarios.name,
      params: [firstName, month, list],
      body,
      patientId,
      sessionId: null,
    };
    // Sempre passa pela aprovação do Matheus: é a primeira mensagem do mês
    await db.from('os_tasks').insert({
      kind: 'aprovar_mensagem',
      title: `Enviar horários de ${month} para ${firstName}`,
      detail: body,
      patient_id: patientId,
      dedupe_key: `proposta_mes:${patientId}:${competence}:${randomUUID().slice(0, 8)}`,
      payload: action,
    });
  }
  await audit('matheus', 'gerou_propostas', 'paciente', patientId, { competencia: competence, quantidade: created.length });
  return { created: created.length, missing };
}
