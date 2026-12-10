// Operações de agenda: disponibilidade, reserva, remarcação, cancelamento e bloqueios.
// Toda escrita passa pela função os_book_session do banco, que revalida a vaga
// com trava. O que está aqui só monta os dados e cuida do Google.
import { computeSlots, type Slot } from './availability';
import { audit, getDb, loadSettings, loadWorkHours, type OsSettings } from './db';
import { createSessionEvent, deleteSessionEvent, flagConflicts } from './google';
import { addDaysToKey, dateKeyInZone, wallTimeToUtc, type Interval } from './time';

export const BOOKING_ERRORS: Record<string, string> = {
  horario_ocupado: 'Esse horário acabou de ser ocupado. Escolha outro.',
  horario_ocupado_google: 'Esse horário está ocupado na agenda do Google.',
  horario_bloqueado: 'Esse horário está bloqueado.',
  agenda_desatualizada: 'A agenda está sendo atualizada. As confirmações automáticas voltam em instantes.',
  status_invalido: 'Status inválido para reserva.',
};

export class BookingError extends Error {
  constructor(public code: string) {
    super(BOOKING_ERRORS[code] ?? code);
  }
}

function errorCode(message: string): string {
  return Object.keys(BOOKING_ERRORS).find((k) => message.includes(k)) ?? 'erro_desconhecido';
}

/** Tudo o que ocupa a agenda entre dois instantes. */
export async function busyIntervals(from: Date, to: Date, opts: { ignoreSessionId?: string } = {}): Promise<Interval[]> {
  const db = getDb();
  const f = from.toISOString();
  const t = to.toISOString();
  const [sessions, blocks, google, legacy] = await Promise.all([
    db.from('os_sessions').select('id, starts_at, ends_at').in('status', ['agendada', 'confirmada']).lt('starts_at', t).gt('ends_at', f),
    db.from('os_blocks').select('starts_at, ends_at').lt('starts_at', t).gt('ends_at', f),
    db.from('os_calendar_busy').select('starts_at, ends_at, os_session_id').lt('starts_at', t).gt('ends_at', f),
    db
      .from('appointments')
      .select('date, start_time, end_time')
      .eq('status', 'confirmado')
      .gte('date', addDaysToKey(f.slice(0, 10), -1))
      .lte('date', addDaysToKey(t.slice(0, 10), 1)),
  ]);
  const out: Interval[] = [];
  for (const s of sessions.data ?? []) {
    if (s.id !== opts.ignoreSessionId) out.push({ start: new Date(s.starts_at), end: new Date(s.ends_at) });
  }
  for (const b of blocks.data ?? []) out.push({ start: new Date(b.starts_at), end: new Date(b.ends_at) });
  for (const g of google.data ?? []) {
    if (!opts.ignoreSessionId || g.os_session_id !== opts.ignoreSessionId) {
      out.push({ start: new Date(g.starts_at), end: new Date(g.ends_at) });
    }
  }
  for (const a of legacy.data ?? []) {
    out.push({
      start: wallTimeToUtc(a.date, String(a.start_time).slice(0, 5), 'America/Sao_Paulo'),
      end: wallTimeToUtc(a.date, String(a.end_time).slice(0, 5), 'America/Sao_Paulo'),
    });
  }
  return out;
}

/** Horários livres a partir de um dia, no fuso do consultório. */
export async function availableSlots(opts: {
  fromKey?: string;
  days?: number;
  settings?: OsSettings;
  ignoreSessionId?: string;
  now?: Date;
}): Promise<Slot[]> {
  const settings = opts.settings ?? (await loadSettings());
  const now = opts.now ?? new Date();
  const fromKey = opts.fromKey ?? dateKeyInZone(now, settings.timezone);
  const days = opts.days ?? settings.bookingHorizonDays;
  const from = wallTimeToUtc(fromKey, '00:00', settings.timezone);
  const to = wallTimeToUtc(addDaysToKey(fromKey, days), '00:00', settings.timezone);
  const [workHours, busy] = await Promise.all([loadWorkHours(), busyIntervals(from, to, { ignoreSessionId: opts.ignoreSessionId })]);
  return computeSlots({
    timeZone: settings.timezone,
    fromKey,
    days,
    workHours,
    sessionMinutes: settings.sessionMinutes,
    bufferMinutes: settings.bufferMinutes,
    minNoticeMinutes: settings.minNoticeHours * 60,
    now,
    busy,
  });
}

type BookInput = {
  startsAt: Date;
  minutes?: number;
  idempotencyKey: string;
  source: 'os' | 'link_publico' | 'secretaria';
  kind?: 'sessao' | 'diagnostico';
  patientId?: string | null;
  contactName?: string | null;
  contactWhatsapp?: string | null;
  status?: 'agendada' | 'confirmada';
  replacesSessionId?: string | null;
  requireFreshSync?: boolean;
};

export type SessionRow = {
  id: string;
  patient_id: string | null;
  contact_name: string | null;
  contact_whatsapp: string | null;
  kind: string;
  modality: string;
  starts_at: string;
  ends_at: string;
  status: string;
  google_event_id: string | null;
  meet_url: string | null;
};

/** Reserva com revalidação no banco e cria o evento no Google (com Meet). */
export async function bookSession(input: BookInput): Promise<SessionRow> {
  const settings = await loadSettings();
  const minutes = input.minutes ?? settings.sessionMinutes;
  const endsAt = new Date(input.startsAt.getTime() + minutes * 60000);
  const db = getDb();

  let name = input.contactName ?? null;
  let whatsapp = input.contactWhatsapp ?? null;
  if (input.patientId && (!name || !whatsapp)) {
    const { data: p } = await db.from('os_patients').select('name, whatsapp').eq('id', input.patientId).single();
    name = name ?? p?.name ?? null;
    whatsapp = whatsapp ?? p?.whatsapp ?? null;
  }

  const { data, error } = await db.rpc('os_book_session', {
    p_starts_at: input.startsAt.toISOString(),
    p_ends_at: endsAt.toISOString(),
    p_idempotency_key: input.idempotencyKey,
    p_source: input.source,
    p_kind: input.kind ?? 'sessao',
    p_patient_id: input.patientId ?? null,
    p_contact_name: name,
    p_contact_whatsapp: whatsapp,
    p_status: input.status ?? 'agendada',
    p_replaces_session_id: input.replacesSessionId ?? null,
    p_require_fresh_sync: input.requireFreshSync ?? false,
  });
  if (error) throw new BookingError(errorCode(error.message));
  const session = data as SessionRow;

  if (!session.google_event_id) await attachGoogleEvent(session, name);
  return session;
}

/** Cria o evento no Google. Se falhar, a sessão fica válida e vira pendência. */
export async function attachGoogleEvent(session: SessionRow, name: string | null) {
  const db = getDb();
  try {
    const firstName = (name ?? 'Contato').split(' ')[0];
    const event = await createSessionEvent({
      id: session.id,
      starts_at: session.starts_at,
      ends_at: session.ends_at,
      modality: session.modality,
      title: session.kind === 'diagnostico' ? `Diagnóstico · ${firstName}` : `Sessão · ${firstName}`,
    });
    if (event) {
      await db.from('os_sessions').update({ google_event_id: event.eventId, meet_url: event.meetUrl }).eq('id', session.id);
      session.google_event_id = event.eventId;
      session.meet_url = event.meetUrl;
    }
  } catch (err) {
    console.error('[os-booking] evento no Google falhou', (err as Error).message);
    await db.from('os_tasks').upsert(
      {
        kind: 'falha_envio',
        title: 'Sessão marcada, mas o evento no Google não foi criado',
        detail: 'Abra a sessão e use "Gerar link do Meet" ou crie o link manualmente.',
        session_id: session.id,
        patient_id: session.patient_id,
        dedupe_key: `google_evento:${session.id}`,
      },
      { onConflict: 'dedupe_key', ignoreDuplicates: true },
    );
  }
}

export async function setSessionStatus(
  sessionId: string,
  status: 'confirmada' | 'realizada' | 'falta' | 'cancelada',
  actor: 'matheus' | 'secretaria' | 'sistema',
  reason?: string,
) {
  const db = getDb();
  const { data: session, error } = await db.from('os_sessions').select('*').eq('id', sessionId).single();
  if (error || !session) throw new Error('sessao_nao_encontrada');

  const patch: Record<string, unknown> = { status };
  if (status === 'confirmada') patch.confirmed_at = new Date().toISOString();
  if (status === 'realizada') {
    if (new Date(session.starts_at) > new Date()) throw new Error('sessao_ainda_nao_aconteceu');
    patch.completed_at = new Date().toISOString();
  }
  if (status === 'cancelada') {
    patch.cancel_reason = reason ?? null;
    patch.needs_reschedule = false;
  }
  const { error: upErr } = await db.from('os_sessions').update(patch).eq('id', sessionId);
  if (upErr) throw new Error(upErr.message);

  if (status === 'cancelada' && session.google_event_id) {
    await deleteSessionEvent(session.google_event_id).catch((e) =>
      console.error('[os-booking] apagar evento falhou', (e as Error).message),
    );
  }
  if (status === 'cancelada') {
    await db.from('os_tasks').update({ status: 'resolvida', resolved_at: new Date().toISOString() }).eq('session_id', sessionId).eq('status', 'aberta');
  }
  await audit(actor, `sessao_${status}`, 'sessao', sessionId, reason ? { motivo: reason } : {});
}

/**
 * Remarca: reserva o novo horário e só então cancela o antigo. Se a nova vaga
 * falhar, a sessão original continua como estava.
 */
export async function rescheduleSession(
  sessionId: string,
  newStart: Date,
  actor: 'matheus' | 'secretaria',
  idempotencyKey: string,
): Promise<SessionRow> {
  const db = getDb();
  const { data: old, error } = await db.from('os_sessions').select('*').eq('id', sessionId).single();
  if (error || !old) throw new Error('sessao_nao_encontrada');
  const minutes = Math.round((new Date(old.ends_at).getTime() - new Date(old.starts_at).getTime()) / 60000);
  const newEnd = new Date(newStart.getTime() + minutes * 60000);
  const overlapsOld = newStart < new Date(old.ends_at) && new Date(old.starts_at) < newEnd;

  // Se o novo horário encosta no antigo, libera o antigo primeiro e devolve se der errado
  if (overlapsOld) await db.from('os_sessions').update({ status: 'cancelada', cancel_reason: 'remarcada' }).eq('id', sessionId);
  try {
    const fresh = await bookSession({
      startsAt: newStart,
      minutes,
      idempotencyKey,
      source: actor === 'secretaria' ? 'secretaria' : 'os',
      kind: old.kind,
      patientId: old.patient_id,
      contactName: old.contact_name,
      contactWhatsapp: old.contact_whatsapp,
      status: 'confirmada',
      replacesSessionId: sessionId,
    });
    await setSessionStatus(sessionId, 'cancelada', actor, 'remarcada');
    await audit(actor, 'remarcar', 'sessao', sessionId, { nova: fresh.id });
    return fresh;
  } catch (err) {
    if (overlapsOld) await db.from('os_sessions').update({ status: old.status, cancel_reason: null }).eq('id', sessionId);
    throw err;
  }
}

/** Bloqueio de agenda. Sessões atingidas ficam em conflito, visíveis, até o Matheus resolver. */
export async function createBlock(startsAt: Date, endsAt: Date, reason: string | null, source: 'os' | 'comando') {
  if (endsAt <= startsAt) throw new Error('bloqueio_invalido');
  const db = getDb();
  const { data, error } = await db
    .from('os_blocks')
    .insert({ starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), reason, source })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await audit('matheus', 'bloquear', 'bloqueio', data.id, { origem: source });
  const conflicts = await flagConflicts();
  return { id: data.id as string, conflicts };
}

export async function removeBlock(blockId: string) {
  const db = getDb();
  await db.from('os_blocks').delete().eq('id', blockId);
  await audit('matheus', 'desbloquear', 'bloqueio', blockId);
}
