// Acesso ao banco do OS. Só roda no servidor e só com a chave service_role.
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAgendaAdminClient } from '@/lib/agenda/admin-server';
import type { WorkHours } from './availability';

export function getDb(): SupabaseClient {
  return getAgendaAdminClient();
}

export function isDbConfigured(): boolean {
  try {
    getDb();
    return true;
  } catch {
    return false;
  }
}

export type OsSettings = {
  timezone: string;
  sessionMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  bookingHorizonDays: number;
  proposalValidHours: number;
  reminderHoursBefore: number;
  syncMaxAgeMinutes: number;
  secretaryMode: 'desligado' | 'assistido' | 'automatico';
  matheusWhatsapp: string | null;
  crisisMessage: string;
  publicBookingEnabled: boolean;
  calendarIds: string[];
};

export async function loadSettings(db = getDb()): Promise<OsSettings> {
  const { data, error } = await db.from('os_settings').select('*').eq('id', 1).single();
  if (error) throw new Error(`os_settings: ${error.code ?? error.message}`);
  return {
    timezone: data.timezone,
    sessionMinutes: data.session_minutes,
    bufferMinutes: data.buffer_minutes,
    minNoticeHours: data.min_notice_hours,
    bookingHorizonDays: data.booking_horizon_days,
    proposalValidHours: data.proposal_valid_hours,
    reminderHoursBefore: data.reminder_hours_before,
    syncMaxAgeMinutes: data.sync_max_age_minutes,
    secretaryMode: data.secretary_mode,
    matheusWhatsapp: data.matheus_whatsapp,
    crisisMessage: data.crisis_message,
    publicBookingEnabled: data.public_booking_enabled,
    calendarIds: data.calendar_ids ?? [],
  };
}

export async function loadWorkHours(db = getDb()): Promise<WorkHours[]> {
  const { data, error } = await db.from('os_work_hours').select('weekday, start_time, end_time').order('weekday').order('start_time');
  if (error) throw new Error(`os_work_hours: ${error.code ?? error.message}`);
  return (data ?? []).map((r) => ({ weekday: r.weekday, start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5) }));
}

type Actor = 'matheus' | 'secretaria' | 'sistema' | 'google' | 'whatsapp' | 'publico';

/** Registra uma ação na trilha de auditoria. Nunca guarda conteúdo de mensagem. */
export async function audit(actor: Actor, action: string, entity: string, entityId: string | null, data: Record<string, unknown> = {}) {
  const { error } = await getDb().from('os_audit').insert({ actor, action, entity, entity_id: entityId, data });
  if (error) console.error('[os-audit] falhou', error.code ?? error.message);
}

/** Cria uma pendência para o Matheus. Com dedupeKey, não repete a mesma. */
export async function createTask(task: {
  kind: string;
  title: string;
  detail?: string | null;
  priority?: 'normal' | 'urgente';
  patientId?: string | null;
  sessionId?: string | null;
  conversationId?: string | null;
  messageId?: string | null;
  dedupeKey?: string | null;
}) {
  const row = {
    kind: task.kind,
    title: task.title,
    detail: task.detail ?? null,
    priority: task.priority ?? 'normal',
    patient_id: task.patientId ?? null,
    session_id: task.sessionId ?? null,
    conversation_id: task.conversationId ?? null,
    message_id: task.messageId ?? null,
    dedupe_key: task.dedupeKey ?? null,
  };
  const query = task.dedupeKey
    ? getDb().from('os_tasks').upsert(row, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id')
    : getDb().from('os_tasks').insert(row).select('id');
  const { data, error } = await query;
  if (error) {
    console.error('[os-task] falhou', error.code ?? error.message);
    return;
  }
  // Aviso no celular só para pendência nova (texto neutro, sem dados do paciente).
  if (data?.length) {
    // Aviso no WhatsApp do profissional (crise, rascunho, pedido de humano…)
    const { alertPro } = await import('@/lib/os/notify-pro');
    await alertPro(task).catch((e) => console.error('[os-alerta] falhou', (e as Error).message));
    const { sendPush } = await import('@/lib/os/push');
    await sendPush('tarefas', {
      title: task.priority === 'urgente' ? 'Pendência urgente' : 'Nova pendência',
      body: 'Abra o Matheus OS para ver o que precisa de você.',
      url: '/os',
      tag: 'tarefas',
    });
  }
}

/** Marca um webhook como processado. Devolve false se já tinha sido. */
export async function claimWebhookEvent(provider: string, eventId: string): Promise<boolean> {
  const { error } = await getDb().from('os_webhook_events').insert({ provider, event_id: eventId });
  if (!error) return true;
  if (error.code === '23505') return false;
  throw new Error(`os_webhook_events: ${error.code ?? error.message}`);
}

/** Normaliza telefone brasileiro para E.164 (+55...). */
export function toE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('55') && digits.length >= 12) return `+${digits}`;
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  return `+${digits}`;
}
