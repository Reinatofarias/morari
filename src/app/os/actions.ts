'use server';

// Ações do Matheus no OS. Cada uma confere o login antes de qualquer coisa:
// ações do servidor podem ser chamadas por POST direto, fora da interface.
import { randomUUID } from 'crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { bookSession, BookingError, createBlock, removeBlock, rescheduleSession, setSessionStatus } from '@/lib/os/booking';
import { audit, getDb, loadSettings, toE164 } from '@/lib/os/db';
import { findPatientOfLead } from '@/lib/os/lead-patient';
import { parseMoneyToCents, computeInvoice, type SessionForBilling } from '@/lib/os/finance';
import { cancelInAsaas, emitInvoice, refreshInvoice } from '@/lib/os/billing';
import { normalizeCpfCnpj } from '@/lib/os/asaas';
import { ensureWatch, isGoogleConfigured, syncCalendar, watchedCalendarIds } from '@/lib/os/google';
import { toPriceRules } from '@/lib/os/queries';
import { plannedDates, type Frequency } from '@/lib/os/recurrence';
import { approveTask, deliverMessage, proposeMonth } from '@/lib/os/secretary';
import { assertOsSession, getOsBase } from '@/lib/os/server';
import { osHref } from '@/lib/os/config';
import { addDaysToKey, dateKeyInZone, wallTimeToUtc } from '@/lib/os/time';
import { SITE_URL } from '@/lib/constants';

function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

/** Volta para a tela com uma mensagem curta (sucesso ou erro). */
async function back(path: string, message: string, kind: 'ok' | 'erro' = 'ok'): Promise<never> {
  const base = await getOsBase();
  const sep = path.includes('?') ? '&' : '?';
  redirect(`${osHref(base, path)}${sep}${kind}=${encodeURIComponent(message)}`);
}

function fail(error: unknown) {
  if (error instanceof BookingError) return error.message;
  const m = (error as Error).message ?? 'erro';
  const known: Record<string, string> = {
    sessao_ainda_nao_aconteceu: 'Só dá para marcar como realizada depois do horário da sessão.',
    bloqueio_invalido: 'O fim do bloqueio precisa ser depois do início.',
    pendencia_nao_encontrada: 'Essa pendência já foi resolvida.',
  };
  return known[m] ?? m;
}

function refresh() {
  revalidatePath('/os', 'layout');
}

// ---------------------------------------------------------------- Agenda
export async function actionCreateBlock(form: FormData) {
  await assertOsSession();
  const settings = await loadSettings();
  const date = str(form, 'date');
  const dateTo = str(form, 'date_to') || date;
  const allDay = form.get('all_day') === 'on';
  const from = str(form, 'from') || '00:00';
  const to = str(form, 'to') || '23:59';
  const reason = str(form, 'reason') || null;
  const back_to = str(form, 'back') || '/agenda';
  let conflicts = 0;
  try {
    if (allDay) {
      const r = await createBlock(
        wallTimeToUtc(date, '00:00', settings.timezone),
        wallTimeToUtc(addDaysToKey(dateTo, 1), '00:00', settings.timezone),
        reason,
        'os',
      );
      conflicts += r.conflicts;
    } else {
      for (let key = date; key <= dateTo; key = addDaysToKey(key, 1)) {
        const r = await createBlock(wallTimeToUtc(key, from, settings.timezone), wallTimeToUtc(key, to, settings.timezone), reason, 'os');
        conflicts += r.conflicts;
      }
    }
  } catch (e) {
    await back(back_to, fail(e), 'erro');
  }
  refresh();
  await back(back_to, conflicts > 0 ? `Bloqueado. ${conflicts} sessão(ões) precisam ser remarcadas: veja em Hoje.` : 'Bloqueado. Nenhuma sessão foi afetada.');
}

export async function actionRemoveBlock(form: FormData) {
  await assertOsSession();
  await removeBlock(str(form, 'id'));
  refresh();
  await back(str(form, 'back') || '/agenda', 'Bloqueio removido.');
}

export async function actionCreateSession(form: FormData) {
  await assertOsSession();
  const settings = await loadSettings();
  const patientId = str(form, 'patient_id');
  const date = str(form, 'date');
  const time = str(form, 'time');
  const backTo = str(form, 'back') || '/agenda';
  if (!patientId || !date || !time) await back(backTo, 'Escolha paciente, dia e horário.', 'erro');
  try {
    await bookSession({
      startsAt: wallTimeToUtc(date, time, settings.timezone),
      idempotencyKey: str(form, 'key') || randomUUID(),
      source: 'os',
      patientId,
      status: form.get('confirmed') === 'on' ? 'confirmada' : 'agendada',
    });
  } catch (e) {
    await back(backTo, fail(e), 'erro');
  }
  refresh();
  await back(backTo, 'Sessão marcada.');
}

export async function actionSessionStatus(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const status = str(form, 'status') as 'confirmada' | 'realizada' | 'falta' | 'cancelada';
  const backTo = str(form, 'back') || '/';
  try {
    await setSessionStatus(id, status, 'matheus', str(form, 'reason') || undefined);
    if (status !== 'cancelada') await getDb().from('os_sessions').update({ needs_reschedule: false }).eq('id', id).eq('status', status);
  } catch (e) {
    await back(backTo, fail(e), 'erro');
  }
  refresh();
  const labels = { confirmada: 'confirmada', realizada: 'marcada como realizada', falta: 'marcada como falta', cancelada: 'cancelada' };
  await back(backTo, `Sessão ${labels[status] ?? 'atualizada'}.`);
}

export async function actionKeepSession(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  await getDb().from('os_sessions').update({ needs_reschedule: false }).eq('id', id);
  await getDb().from('os_tasks').update({ status: 'resolvida', resolved_at: new Date().toISOString() }).eq('session_id', id).eq('kind', 'conflito_agenda').eq('status', 'aberta');
  await audit('matheus', 'manteve_sessao', 'sessao', id);
  refresh();
  await back(str(form, 'back') || '/', 'Sessão mantida no horário.');
}

export async function actionReschedule(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const start = str(form, 'start');
  const backTo = str(form, 'back') || `/agenda/sessao/${id}`;
  if (!start) await back(backTo, 'Escolha o novo horário.', 'erro');
  let newId = '';
  try {
    const fresh = await rescheduleSession(id, new Date(start), 'matheus', str(form, 'key') || randomUUID());
    newId = fresh.id;
  } catch (e) {
    await back(backTo, fail(e), 'erro');
  }
  refresh();
  await back(`/agenda/sessao/${newId}`, 'Sessão remarcada. O paciente ainda não foi avisado: use a conversa para avisar.');
}

export async function actionSyncNow() {
  await assertOsSession();
  if (!(await isGoogleConfigured())) await back('/agenda', 'O Google Agenda não está configurado neste ambiente.', 'erro');
  let changed = 0;
  try {
    for (const id of await watchedCalendarIds()) {
      changed += (await syncCalendar(id)).changed;
      await ensureWatch(id, process.env.OS_PUBLIC_URL?.trim() || SITE_URL).catch((e) =>
        console.error('[os] canal do Google não abriu', (e as Error).message),
      );
    }
  } catch (e) {
    await back('/agenda', `Falha ao sincronizar: ${fail(e)}`, 'erro');
  }
  refresh();
  await back('/agenda', `Agenda sincronizada (${changed} alteração(ões)).`);
}

// ---------------------------------------------------------------- Pendências
export async function actionApproveTask(form: FormData) {
  await assertOsSession();
  const backTo = str(form, 'back') || '/';
  try {
    await approveTask(str(form, 'id'), str(form, 'reply') || undefined);
  } catch (e) {
    await back(backTo, fail(e), 'erro');
  }
  refresh();
  await back(backTo, 'Feito.');
}

export async function actionDismissTask(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const db = getDb();
  const { data: task } = await db.from('os_tasks').select('message_id').eq('id', id).single();
  await db.from('os_tasks').update({ status: str(form, 'resolved') ? 'resolvida' : 'descartada', resolved_at: new Date().toISOString() }).eq('id', id);
  if (task?.message_id) await db.from('os_messages').delete().eq('id', task.message_id).eq('status', 'rascunho');
  await audit('matheus', 'fechou_pendencia', 'pendencia', id);
  refresh();
  await back(str(form, 'back') || '/', 'Pendência fechada.');
}

// ---------------------------------------------------------------- Conversas
export async function actionSendMessage(form: FormData) {
  await assertOsSession();
  const conversationId = str(form, 'conversation_id');
  const body = str(form, 'body');
  const backTo = `/conversas?c=${conversationId}`;
  if (!body) await back(backTo, 'Escreva a mensagem.', 'erro');
  const res = await deliverMessage(conversationId, body, 'matheus');
  // Humano respondeu: o agente de IA pausa nesta conversa (ignora se a coluna ainda não existe)
  if (res.ok) await pauseAgent(conversationId);
  refresh();
  if (!res.ok) await back(backTo, res.error, 'erro');
  await back(backTo, 'Enviada.');
}

export async function actionToggleSecretary(form: FormData) {
  await assertOsSession();
  const id = str(form, 'conversation_id');
  const enabled = str(form, 'enabled') === '1';
  await getDb().from('os_conversations').update({ secretary_enabled: enabled, state: {} }).eq('id', id);
  await audit('matheus', enabled ? 'ligou_secretaria' : 'desligou_secretaria', 'conversa', id);
  refresh();
  await back(`/conversas?c=${id}`, enabled ? 'Secretária ligada nesta conversa.' : 'Secretária desligada nesta conversa.');
}

export async function actionMarkRead(form: FormData) {
  await assertOsSession();
  const id = str(form, 'conversation_id');
  await getDb().from('os_conversations').update({ unread_count: 0, needs_reply: false }).eq('id', id);
  refresh();
  await back(`/conversas?c=${id}`, 'Marcada como resolvida.');
}

async function pauseAgent(conversationId: string, fixedHours?: number) {
  const db = getDb();
  let pause = fixedHours;
  if (pause === undefined) {
    const { data } = await db.from('os_agents').select('human_pause_hours').eq('enabled', true).limit(1).maybeSingle();
    pause = data?.human_pause_hours ?? 12;
  }
  const hours = Math.max(pause ?? 12, 1);
  await db
    .from('os_conversations')
    .update({ human_until: new Date(Date.now() + hours * 3600000).toISOString(), agent_replies: 0 })
    .eq('id', conversationId);
}

/** Assumir a conversa (o agente para de responder) ou devolver para o agente. */
export async function actionTakeOver(form: FormData) {
  await assertOsSession();
  const id = str(form, 'conversation_id');
  const take = str(form, 'take') === '1';
  if (take) await pauseAgent(id, 24 * 7);
  else await getDb().from('os_conversations').update({ human_until: null, agent_replies: 0, secretary_enabled: true }).eq('id', id);
  await audit('matheus', take ? 'assumiu_conversa' : 'devolveu_ao_agente', 'conversa', id);
  refresh();
  await back(`/conversas?c=${id}`, take ? 'Você assumiu a conversa. O agente não responde até você devolver.' : 'Conversa devolvida ao agente.');
}

export async function actionConversationFlag(form: FormData) {
  await assertOsSession();
  const id = str(form, 'conversation_id');
  const field = str(form, 'field');
  const value = str(form, 'value') === '1';
  if (field !== 'pinned' && field !== 'archived') await back(`/conversas?c=${id}`, 'Ação inválida.', 'erro');
  await getDb().from('os_conversations').update({ [field]: value }).eq('id', id);
  refresh();
  await back(field === 'archived' && value ? '/conversas' : `/conversas?c=${id}`, field === 'pinned' ? (value ? 'Conversa fixada.' : 'Conversa desafixada.') : value ? 'Conversa arquivada.' : 'Conversa desarquivada.');
}

export async function actionConversationTags(form: FormData) {
  await assertOsSession();
  const id = str(form, 'conversation_id');
  const tags = str(form, 'tags')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 8);
  await getDb().from('os_conversations').update({ tags }).eq('id', id);
  refresh();
  await back(`/conversas?c=${id}`, 'Etiquetas salvas.');
}

/** Aprova (e envia) um rascunho do agente direto da conversa. */
export async function actionApproveDraft(form: FormData) {
  await assertOsSession();
  const conversationId = str(form, 'conversation_id');
  const messageId = str(form, 'message_id');
  const { data: task } = await getDb().from('os_tasks').select('id').eq('message_id', messageId).eq('status', 'aberta').maybeSingle();
  try {
    if (!task) throw new Error('pendencia_nao_encontrada');
    await approveTask(task.id, str(form, 'reply') || undefined);
  } catch (e) {
    await back(`/conversas?c=${conversationId}`, fail(e), 'erro');
  }
  refresh();
  await back(`/conversas?c=${conversationId}`, 'Enviada.');
}

export async function actionDiscardDraft(form: FormData) {
  await assertOsSession();
  const conversationId = str(form, 'conversation_id');
  const messageId = str(form, 'message_id');
  const db = getDb();
  await db.from('os_tasks').update({ status: 'descartada', resolved_at: new Date().toISOString() }).eq('message_id', messageId).eq('status', 'aberta');
  await db.from('os_messages').delete().eq('id', messageId).eq('status', 'rascunho');
  refresh();
  await back(`/conversas?c=${conversationId}`, 'Rascunho descartado.');
}

// ---------------------------------------------------------------- Pacientes
export async function actionCreatePatient(form: FormData) {
  await assertOsSession();
  const name = str(form, 'name');
  if (!name) await back('/pacientes', 'Informe o nome.', 'erro');
  const { data, error } = await getDb()
    .from('os_patients')
    .insert({
      name,
      whatsapp: toE164(str(form, 'whatsapp')),
      email: str(form, 'email') || null,
      modality: str(form, 'modality') || 'online',
      started_on: str(form, 'started_on') || null,
      whatsapp_consent: form.get('consent') === 'on',
      source_lead_id: str(form, 'lead_id') || null,
    })
    .select('id')
    .single();
  if (error) await back('/pacientes', error.code === '23505' ? 'Já existe paciente com esse WhatsApp.' : error.message, 'erro');
  // Liga a conversa existente desse número ao paciente
  const phone = toE164(str(form, 'whatsapp'));
  if (phone) await getDb().from('os_conversations').update({ patient_id: data!.id, display_name: name }).eq('external_id', phone);
  await audit('matheus', 'criou_paciente', 'paciente', data!.id);
  refresh();
  await back(`/pacientes/${data!.id}`, 'Paciente cadastrado. Agora defina a frequência e o valor.');
}

export async function actionUpdatePatient(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const cpf = str(form, 'cpf_cnpj');
  if (cpf && !normalizeCpfCnpj(cpf)) await back(`/pacientes/${id}`, 'CPF ou CNPJ inválido: use 11 ou 14 dígitos.', 'erro');
  const { error } = await getDb()
    .from('os_patients')
    .update({
      name: str(form, 'name'),
      whatsapp: toE164(str(form, 'whatsapp')),
      email: str(form, 'email') || null,
      cpf_cnpj: normalizeCpfCnpj(str(form, 'cpf_cnpj')),
      status: str(form, 'status') || 'ativo',
      modality: str(form, 'modality') || 'online',
      started_on: str(form, 'started_on') || null,
      admin_notes: str(form, 'admin_notes') || null,
      whatsapp_consent: form.get('consent') === 'on',
    })
    .eq('id', id);
  if (error) await back(`/pacientes/${id}`, error.message, 'erro');
  await audit('matheus', 'editou_paciente', 'paciente', id);
  refresh();
  await back(`/pacientes/${id}`, 'Dados salvos.');
}

export async function actionSavePlan(form: FormData) {
  await assertOsSession();
  const id = str(form, 'patient_id');
  const db = getDb();
  const weekday = str(form, 'weekday');
  await db.from('os_care_plans').update({ active: false }).eq('patient_id', id).eq('active', true);
  const { error } = await db.from('os_care_plans').insert({
    patient_id: id,
    frequency: str(form, 'frequency'),
    preferred_weekday: weekday === '' ? null : Number(weekday),
    preferred_time: str(form, 'time') || null,
    anchor_date: str(form, 'anchor') || null,
  });
  if (error) await back(`/pacientes/${id}`, error.message, 'erro');
  await audit('matheus', 'definiu_plano', 'paciente', id);
  refresh();
  await back(`/pacientes/${id}`, 'Frequência salva.');
}

export async function actionAddPrice(form: FormData) {
  await assertOsSession();
  const id = str(form, 'patient_id');
  const amount = parseMoneyToCents(str(form, 'amount'));
  const validFrom = str(form, 'valid_from');
  if (amount === null || !validFrom) await back(`/pacientes/${id}`, 'Informe o valor e a data de início.', 'erro');
  if (str(form, 'billing_mode') === 'pacote' && !(Number(str(form, 'included')) > 0)) {
    await back(`/pacientes/${id}`, 'No pacote, informe quantas sessões ele tem (campo "Sessões no plano").', 'erro');
  }
  const db = getDb();
  // Fecha a vigência anterior no dia anterior
  await db.from('os_prices').update({ valid_to: addDaysToKey(validFrom, -1) }).eq('patient_id', id).is('valid_to', null).lt('valid_from', validFrom);
  const extra = str(form, 'extra') ? parseMoneyToCents(str(form, 'extra')) : null;
  const { error } = await db.from('os_prices').insert({
    patient_id: id,
    billing_mode: str(form, 'billing_mode'),
    amount_cents: amount,
    sessions_included: str(form, 'included') ? Number(str(form, 'included')) : null,
    extra_session_cents: extra,
    charge_no_show: form.get('charge_no_show') === 'on',
    valid_from: validFrom,
  });
  if (error) await back(`/pacientes/${id}`, error.message, 'erro');
  await audit('matheus', 'definiu_valor', 'paciente', id);
  refresh();
  await back(`/pacientes/${id}`, 'Valor salvo. O histórico anterior foi preservado.');
}

export async function actionProposeMonth(form: FormData) {
  await assertOsSession();
  const id = str(form, 'patient_id');
  const competence = str(form, 'competence');
  const { data: plan } = await getDb().from('os_care_plans').select('*').eq('patient_id', id).eq('active', true).maybeSingle();
  if (!plan || plan.preferred_weekday === null || !plan.preferred_time) {
    await back(`/pacientes/${id}`, 'Defina a frequência, o dia e o horário preferido antes.', 'erro');
  }
  const dates = plannedDates(
    { frequency: plan!.frequency as Frequency, preferredWeekday: plan!.preferred_weekday, anchorDate: plan!.anchor_date },
    competence,
  );
  if (dates.length === 0) await back(`/pacientes/${id}`, 'Este plano não gera sessões automáticas (avulso).', 'erro');
  const r = await proposeMonth(id, competence, dates, String(plan!.preferred_time).slice(0, 5));
  refresh();
  await back(
    `/pacientes/${id}`,
    `${r.created} horário(s) reservados como proposta.${r.missing.length ? ` Sem vaga em: ${r.missing.map((d) => d.split('-').reverse().join('/')).join(', ')}.` : ''} Aprove o envio em Hoje.`,
  );
}

// ---------------------------------------------------------------- Leads
export async function actionMoveLead(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  await getDb().from('crm_leads').update({ stage_id: str(form, 'stage_id') }).eq('id', id);
  await getDb().from('crm_activities').insert({ lead_id: id, type: 'etapa', content: 'Etapa alterada pelo Matheus OS' });
  refresh();
  await back('/leads', 'Lead movido.');
}

export async function actionConvertLead(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const db = getDb();
  const { data: lead } = await db.from('crm_leads').select('*').eq('id', id).maybeSingle();
  if (!lead) return back('/leads', 'Lead não encontrado.', 'erro');
  const phone = toE164(lead.phone);

  // Quem já tem ficha (mesmo lead ou mesmo WhatsApp) não é cadastrado de novo.
  let patientId = await findPatientOfLead(lead);
  const isNew = !patientId;
  if (!patientId) {
    const { data, error } = await db
      .from('os_patients')
      .insert({ name: lead.name, whatsapp: phone, email: lead.email, source_lead_id: id, started_on: dateKeyInZone(new Date(), (await loadSettings()).timezone) })
      .select('id')
      .single();
    if (data) patientId = data.id as string;
    // Clique repetido: a outra chamada já cadastrou.
    else if (error?.code === '23505') patientId = await findPatientOfLead(lead);
    if (!patientId) return back(`/leads/${id}`, 'Não foi possível cadastrar o paciente. Tente de novo.', 'erro');
  } else {
    await db.from('os_patients').update({ source_lead_id: id }).eq('id', patientId).is('source_lead_id', null);
  }

  const { data: won } = await db.from('crm_stages').select('id, name').eq('kind', 'won').order('position').limit(1).maybeSingle();
  if (won && won.id !== lead.stage_id) await db.from('crm_leads').update({ stage_id: won.id }).eq('id', id);
  if (phone) await db.from('os_conversations').update({ patient_id: patientId }).eq('external_id', phone);
  await db.from('crm_activities').insert({ lead_id: id, type: 'sistema', content: isNew ? 'Lead virou paciente.' : 'Lead ligado a um paciente que já tinha ficha.' });
  await audit('matheus', 'converteu_lead', 'paciente', patientId, { lead: id });
  refresh();
  return back(
    `/pacientes/${patientId}`,
    isNew
      ? 'Lead virou paciente. Defina a frequência, o valor e a autorização para lembretes.'
      : 'Essa pessoa já tinha ficha de paciente. O lead foi ligado a ela.',
  );
}

export async function actionLogOutreach(form: FormData) {
  await assertOsSession();
  await getDb().from('os_outreach').insert({
    lead_id: str(form, 'lead_id') || null,
    channel: str(form, 'channel') || 'whatsapp',
    sender: str(form, 'sender') || null,
    script_key: str(form, 'script_key') || 'sem-roteiro',
  });
  refresh();
  await back('/leads?aba=metricas', 'Envio registrado.');
}

export async function actionOutreachReplied(form: FormData) {
  await assertOsSession();
  await getDb().from('os_outreach').update({ replied_at: new Date().toISOString() }).eq('id', str(form, 'id')).is('replied_at', null);
  refresh();
  await back('/leads?aba=metricas', 'Resposta registrada.');
}

// ---------------------------------------------------------------- Financeiro
export async function actionApproveInvoice(form: FormData) {
  await assertOsSession();
  const settings = await loadSettings();
  const patientId = str(form, 'patient_id');
  const competence = str(form, 'competence');
  const db = getDb();
  const tz = settings.timezone;
  const from = wallTimeToUtc(competence, '00:00', tz);
  const to = wallTimeToUtc(addDaysToKey(competence, 32).slice(0, 8) + '01', '00:00', tz);
  const [{ data: sessions }, { data: prices }, { data: past }] = await Promise.all([
    db.from('os_sessions').select('id, starts_at, status').eq('patient_id', patientId).gte('starts_at', from.toISOString()).lt('starts_at', to.toISOString()),
    db.from('os_prices').select('*').eq('patient_id', patientId),
    db.from('os_sessions').select('id, starts_at, status').eq('patient_id', patientId).lt('starts_at', from.toISOString()).in('status', ['realizada', 'falta']),
  ]);
  const toBilling = (s: { id: string; starts_at: string; status: SessionForBilling['status'] }) => ({ id: s.id, dateKey: dateKeyInZone(new Date(s.starts_at), tz), status: s.status });
  // Recalcula no servidor: nunca confia no total vindo do formulário
  const preview = computeInvoice(competence, (sessions ?? []).map(toBilling), toPriceRules(prices ?? []), dateKeyInZone(new Date(), tz), (past ?? []).map(toBilling));
  if (preview.pendencies.length > 0 && form.get('force') !== 'on') {
    await back(`/financeiro?mes=${competence}`, `Resolva antes: ${preview.pendencies[0]}`, 'erro');
  }
  const { error } = await db.from('os_invoices').insert({
    patient_id: patientId,
    competence,
    total_cents: preview.totalCents,
    billing_mode: preview.billingMode,
    breakdown: preview,
    supersedes_id: str(form, 'supersedes') || null,
  });
  if (error) await back(`/financeiro?mes=${competence}`, error.code === '23505' ? 'Já existe cobrança aprovada para este mês.' : error.message, 'erro');
  await audit('matheus', 'aprovou_cobranca', 'paciente', patientId, { competencia: competence, total: preview.totalCents });
  refresh();
  await back(`/financeiro?mes=${competence}`, 'Cobrança aprovada.');
}

export async function actionInvoiceStatus(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const status = str(form, 'status') as 'enviada' | 'paga' | 'cancelada';
  const competence = str(form, 'competence');
  const patch: Record<string, unknown> = { status };
  if (status === 'enviada') patch.sent_at = new Date().toISOString();
  if (status === 'paga') patch.paid_at = new Date().toISOString();
  if (status === 'cancelada') {
    patch.cancelled_at = new Date().toISOString();
    patch.cancel_reason = str(form, 'reason') || 'correção';
  }
  const link = str(form, 'payment_link');
  if (link) patch.payment_link = link;
  if (status === 'cancelada') {
    // Emitida no Asaas: remove lá antes, para o paciente não pagar uma cobrança que não vale mais
    try {
      if (await cancelInAsaas(id)) await audit('matheus', 'removeu_cobranca_asaas', 'cobranca', id);
    } catch (error) {
      await back(`/financeiro?mes=${competence}`, `Não cancelei: ${(error as Error).message}`, 'erro');
    }
  }
  await getDb().from('os_invoices').update(patch).eq('id', id);
  await audit('matheus', `cobranca_${status}`, 'cobranca', id);
  refresh();
  await back(`/financeiro?mes=${competence}`, status === 'cancelada' ? 'Cobrança cancelada. Gere a corrigida na mesma linha.' : 'Cobrança atualizada.');
}

export async function actionEmitInvoice(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const competence = str(form, 'competence');
  if (form.get('confirm') !== 'on') await back(`/financeiro?mes=${competence}&emitir=${id}`, 'Confira a prévia e marque a confirmação para emitir.', 'erro');
  let message = '';
  try {
    await emitInvoice(id, str(form, 'due_date'));
  } catch (error) {
    message = (error as Error).message;
  }
  refresh();
  if (message) await back(`/financeiro?mes=${competence}&emitir=${id}`, `Não emiti: ${message}`, 'erro');
  await back(`/financeiro?mes=${competence}`, 'Cobrança emitida no Asaas. O link de pagamento está na linha do paciente.');
}

export async function actionRefreshInvoice(form: FormData) {
  await assertOsSession();
  const competence = str(form, 'competence');
  let message = '';
  try {
    message = (await refreshInvoice(str(form, 'id'))) ? 'Situação atualizada pelo Asaas.' : 'Nada mudou no Asaas.';
  } catch (error) {
    await back(`/financeiro?mes=${competence}`, (error as Error).message, 'erro');
  }
  refresh();
  await back(`/financeiro?mes=${competence}`, message);
}

// ---------------------------------------------------------------- Configurações
export async function actionSaveSettings(form: FormData) {
  await assertOsSession();
  const num = (k: string) => Number(str(form, k));
  const { error } = await getDb()
    .from('os_settings')
    .update({
      session_minutes: num('session_minutes'),
      buffer_minutes: num('buffer_minutes'),
      min_notice_hours: num('min_notice_hours'),
      booking_horizon_days: num('booking_horizon_days'),
      proposal_valid_hours: num('proposal_valid_hours'),
      reminder_hours_before: num('reminder_hours_before'),
      secretary_mode: str(form, 'secretary_mode'),
      matheus_whatsapp: toE164(str(form, 'matheus_whatsapp')),
      public_booking_enabled: form.get('public_booking_enabled') === 'on',
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1);
  if (error) await back('/configuracoes', error.message, 'erro');
  await audit('matheus', 'salvou_configuracoes', 'configuracoes', '1');
  refresh();
  await back('/configuracoes', 'Configurações salvas.');
}

export async function actionSaveWorkHours(form: FormData) {
  await assertOsSession();
  const rows: { weekday: number; start_time: string; end_time: string }[] = [];
  for (let wd = 0; wd <= 6; wd++) {
    const spec = str(form, `wd_${wd}`);
    if (!spec) continue;
    for (const part of spec.split(',')) {
      const m = /^\s*(\d{1,2}):?(\d{2})?\s*[-–a]\s*(\d{1,2}):?(\d{2})?\s*$/.exec(part);
      if (!m) await back('/configuracoes', `Não entendi o horário "${part.trim()}". Use 08:00-12:00.`, 'erro');
      const start = `${m![1].padStart(2, '0')}:${m![2] ?? '00'}`;
      const end = `${m![3].padStart(2, '0')}:${m![4] ?? '00'}`;
      if (end <= start) await back('/configuracoes', `O fim precisa ser depois do início em "${part.trim()}".`, 'erro');
      rows.push({ weekday: wd, start_time: start, end_time: end });
    }
  }
  const db = getDb();
  await db.from('os_work_hours').delete().gte('weekday', 0);
  if (rows.length) await db.from('os_work_hours').insert(rows);
  await audit('matheus', 'salvou_jornada', 'configuracoes', '1');
  refresh();
  await back('/configuracoes', 'Jornada salva.');
}

// ---------------------------------------------------------------- Central de Inovação
const INNOVATION_STATUS = ['recebido', 'em_analise', 'em_teste', 'aprovado', 'reprovado', 'implementado'];
const INNOVATION_COMPLEXITY = ['baixa', 'media', 'alta'];

function innovationFields(form: FormData) {
  const opt = (k: string, max = 2000) => str(form, k).slice(0, max) || null;
  const link = opt('link', 500);
  const complexity = str(form, 'complexity');
  return {
    name: str(form, 'name').slice(0, 200),
    category: opt('category', 80),
    link: link && /^https?:\/\//i.test(link) ? link : link ? `https://${link}` : null,
    description: opt('description'),
    problem: opt('problem'),
    estimated_cost: opt('estimated_cost', 200),
    integrations: opt('integrations'),
    complexity: INNOVATION_COMPLEXITY.includes(complexity) ? complexity : null,
    submitted_by: opt('submitted_by', 80),
  };
}

export async function actionCreateInnovation(form: FormData) {
  await assertOsSession();
  const fields = innovationFields(form);
  if (!fields.name) await back('/inovacao', 'Informe o nome da ferramenta ou ideia.', 'erro');
  const { data, error } = await getDb().from('os_innovations').insert(fields).select('id').single();
  if (error) await back('/inovacao', error.message, 'erro');
  await audit('matheus', 'registrou_inovacao', 'inovacao', data!.id as string, { name: fields.name });
  refresh();
  await back('/inovacao', 'Registrado. Está em "Recebido".');
}

export async function actionUpdateInnovation(form: FormData) {
  await assertOsSession();
  const id = str(form, 'id');
  const status = str(form, 'status');
  const fields = innovationFields(form);
  if (!fields.name) await back('/inovacao', 'O nome não pode ficar vazio.', 'erro');
  const { error } = await getDb()
    .from('os_innovations')
    .update({
      ...fields,
      status: INNOVATION_STATUS.includes(status) ? status : 'recebido',
      technical_opinion: str(form, 'technical_opinion').slice(0, 4000) || null,
      final_decision: str(form, 'final_decision').slice(0, 2000) || null,
    })
    .eq('id', id);
  if (error) await back('/inovacao', error.message, 'erro');
  await audit('matheus', 'atualizou_inovacao', 'inovacao', id, { status });
  refresh();
  await back(`/inovacao?aba=${status}`, 'Atualizado.');
}
