// Sincronização com o Google Agenda.
//
// Fonte de verdade: as sessões moram no OS. Do Google o OS guarda só intervalos
// ocupados (sem título nem descrição). Eventos criados pelo OS levam o ID da
// sessão em extendedProperties.private.os_session_id, o que evita ciclos.
//
// Caminho de atualização: notificação do Google (webhook) → sincronização
// incremental com syncToken. Rede de segurança: reconciliação periódica pelo cron
// e renovação do canal de notificação antes de expirar.
import { randomUUID } from 'crypto';
import { getAccessToken } from '@/lib/agenda/google-calendar';
import { audit, createTask, getDb, loadSettings } from './db';
import { wallTimeToUtc } from './time';

const API = 'https://www.googleapis.com/calendar/v3';

type GoogleEvent = {
  id: string;
  status?: string;
  transparency?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
  hangoutLink?: string;
  summary?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
};

/** Link de vídeo do evento (Meet ou outro informado na conferência). */
export function eventMeetUrl(ev: GoogleEvent): string | null {
  if (ev.hangoutLink) return ev.hangoutLink;
  const video = ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video' && e.uri);
  return video?.uri ?? null;
}

/** Colunas novas (meet_url, title) podem ainda não existir se o SQL não foi rodado. */
function isMissingColumn(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === '42703' || error.code === 'PGRST204' || /column/i.test(error.message ?? ''));
}

function clean(value: string | undefined) {
  const v = value?.trim().replace(/^['"]|['"]$/g, '');
  return v ? v : undefined;
}

/** Agenda onde o OS cria os eventos das sessões. */
export function primaryCalendarId(): string | null {
  return clean(process.env.GOOGLE_CALENDAR_ID) ?? null;
}

/** Agendas que bloqueiam horário: as escolhidas nas configurações, senão a principal. */
export async function watchedCalendarIds(): Promise<string[]> {
  const settings = await loadSettings();
  if (settings.calendarIds.length > 0) return settings.calendarIds;
  const primary = primaryCalendarId();
  return primary ? [primary] : [];
}

export async function isGoogleConfigured(): Promise<boolean> {
  try {
    return !!primaryCalendarId() && !!(await getAccessToken());
  } catch {
    return false;
  }
}

async function googleFetch(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error('google_nao_configurado');
  return fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}

function eventToInterval(ev: GoogleEvent, timeZone: string): { start: Date; end: Date } | null {
  if (ev.start?.dateTime && ev.end?.dateTime) return { start: new Date(ev.start.dateTime), end: new Date(ev.end.dateTime) };
  if (ev.start?.date && ev.end?.date) {
    return { start: wallTimeToUtc(ev.start.date, '00:00', timeZone), end: wallTimeToUtc(ev.end.date, '00:00', timeZone) };
  }
  return null;
}

/**
 * Sincroniza uma agenda. Incremental quando há syncToken; completa quando não há
 * ou quando o Google responde 410 (token expirado). Idempotente: pode rodar várias
 * vezes e em qualquer ordem, porque grava o estado atual de cada evento.
 */
export async function syncCalendar(calendarId: string): Promise<{ changed: number; full: boolean }> {
  const db = getDb();
  const settings = await loadSettings(db);
  const { data: state } = await db.from('os_calendar_sync').select('sync_token').eq('calendar_id', calendarId).maybeSingle();

  let syncToken: string | null = state?.sync_token ?? null;
  let full = !syncToken;
  let pageToken: string | undefined;
  let nextSyncToken: string | undefined;
  let changed = 0;
  const horizonStart = Date.now() - 86400000;
  const horizonEnd = Date.now() + 180 * 86400000;

  try {
    for (let guard = 0; guard < 50; guard++) {
      const params = new URLSearchParams({ singleEvents: 'true', maxResults: '250', showDeleted: 'true' });
      if (syncToken) params.set('syncToken', syncToken);
      if (pageToken) params.set('pageToken', pageToken);
      const res = await googleFetch(`/calendars/${encodeURIComponent(calendarId)}/events?${params}`);

      if (res.status === 410) {
        // Token inválido: recomeça do zero e limpa a cópia desta agenda
        await db.from('os_calendar_busy').delete().eq('calendar_id', calendarId);
        syncToken = null;
        pageToken = undefined;
        full = true;
        continue;
      }
      const body = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string; error?: { message?: string } };
      if (!res.ok) throw new Error(body.error?.message ?? `google_${res.status}`);

      const upserts: Record<string, unknown>[] = [];
      const deletes: string[] = [];
      for (const ev of body.items ?? []) {
        const interval = eventToInterval(ev, settings.timezone);
        if (
          !interval ||
          ev.status === 'cancelled' ||
          ev.transparency === 'transparent' ||
          interval.end.getTime() < horizonStart ||
          interval.start.getTime() > horizonEnd
        ) {
          deletes.push(ev.id);
          continue;
        }
        upserts.push({
          calendar_id: calendarId,
          google_event_id: ev.id,
          starts_at: interval.start.toISOString(),
          ends_at: interval.end.toISOString(),
          os_session_id: ev.extendedProperties?.private?.os_session_id ?? null,
          meet_url: eventMeetUrl(ev),
          title: ev.summary?.slice(0, 200) ?? null,
          updated_at: new Date().toISOString(),
        });
      }
      if (upserts.length) {
        let { error } = await db.from('os_calendar_busy').upsert(upserts, { onConflict: 'calendar_id,google_event_id' });
        if (isMissingColumn(error)) {
          const basic = upserts.map(({ meet_url: _m, title: _t, ...rest }) => rest);
          ({ error } = await db.from('os_calendar_busy').upsert(basic, { onConflict: 'calendar_id,google_event_id' }));
        }
        if (error) throw new Error(`os_calendar_busy: ${error.code ?? error.message}`);
      }
      if (deletes.length) {
        await db.from('os_calendar_busy').delete().eq('calendar_id', calendarId).in('google_event_id', deletes);
      }
      changed += upserts.length + deletes.length;

      pageToken = body.nextPageToken;
      if (!pageToken) {
        nextSyncToken = body.nextSyncToken;
        break;
      }
    }

    await db.from('os_calendar_sync').upsert(
      {
        calendar_id: calendarId,
        sync_token: nextSyncToken ?? syncToken,
        last_synced_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'calendar_id' },
    );
    if (changed > 0) await flagConflicts();
    return { changed, full };
  } catch (error) {
    const message = (error as Error).message.slice(0, 300);
    await db.from('os_calendar_sync').upsert(
      { calendar_id: calendarId, last_error: message, updated_at: new Date().toISOString() },
      { onConflict: 'calendar_id' },
    );
    throw error;
  }
}

/**
 * Sessões ativas que agora batem com um bloqueio (do OS ou do Google) ficam
 * marcadas para remarcar e geram uma pendência. A sessão continua visível até
 * o Matheus resolver.
 */
export async function flagConflicts(): Promise<number> {
  const db = getDb();
  const now = new Date().toISOString();
  const { data: sessions } = await db
    .from('os_sessions')
    .select('id, starts_at, ends_at, patient_id, contact_name, needs_reschedule')
    .in('status', ['agendada', 'confirmada'])
    .gte('ends_at', now);
  if (!sessions?.length) return 0;

  const [{ data: blocks }, { data: busy }] = await Promise.all([
    db.from('os_blocks').select('starts_at, ends_at').gte('ends_at', now),
    db.from('os_calendar_busy').select('starts_at, ends_at, os_session_id').gte('ends_at', now),
  ]);
  const others = [
    ...(blocks ?? []).map((b) => ({ s: b.starts_at, e: b.ends_at, own: null as string | null })),
    ...(busy ?? []).map((b) => ({ s: b.starts_at, e: b.ends_at, own: b.os_session_id as string | null })),
  ];

  let flagged = 0;
  for (const session of sessions) {
    const hit = others.some((o) => o.own !== session.id && o.s < session.ends_at && session.starts_at < o.e);
    if (hit && !session.needs_reschedule) {
      await db.from('os_sessions').update({ needs_reschedule: true }).eq('id', session.id);
      await createTask({
        kind: 'conflito_agenda',
        title: `Conflito: ${session.contact_name ?? 'sessão'} caiu num horário bloqueado`,
        detail: 'A sessão continua marcada até você decidir. Abra a sessão para remarcar ou manter.',
        priority: 'urgente',
        sessionId: session.id,
        patientId: session.patient_id,
        dedupeKey: `conflito:${session.id}`,
      });
      await audit('sistema', 'conflito_detectado', 'sessao', session.id);
      flagged++;
    }
  }
  return flagged;
}

/** Abre (ou renova) o canal de notificações de uma agenda. */
export async function ensureWatch(calendarId: string, baseUrl: string, force = false): Promise<void> {
  const db = getDb();
  const { data: state } = await db.from('os_calendar_sync').select('*').eq('calendar_id', calendarId).maybeSingle();
  const expires = state?.channel_expires_at ? new Date(state.channel_expires_at).getTime() : 0;
  if (!force && expires > Date.now() + 24 * 3600000) return;

  if (state?.channel_id && state?.channel_resource_id) {
    await googleFetch('/channels/stop', {
      method: 'POST',
      body: JSON.stringify({ id: state.channel_id, resourceId: state.channel_resource_id }),
    }).catch(() => undefined);
  }

  const channelId = randomUUID();
  const token = randomUUID();
  const res = await googleFetch(`/calendars/${encodeURIComponent(calendarId)}/events/watch`, {
    method: 'POST',
    body: JSON.stringify({
      id: channelId,
      type: 'web_hook',
      address: `${baseUrl}/api/os/google/webhook`,
      token,
      params: { ttl: String(7 * 24 * 3600) },
    }),
  });
  const body = (await res.json()) as { resourceId?: string; expiration?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message ?? `google_watch_${res.status}`);

  await db.from('os_calendar_sync').upsert(
    {
      calendar_id: calendarId,
      channel_id: channelId,
      channel_resource_id: body.resourceId ?? null,
      channel_token: token,
      channel_expires_at: body.expiration ? new Date(Number(body.expiration)).toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'calendar_id' },
  );
  await audit('sistema', 'canal_google_renovado', 'agenda', calendarId);
}

/** Valida uma notificação do Google e devolve a agenda que mudou. */
export async function calendarForNotification(channelId: string | null, token: string | null): Promise<string | null> {
  if (!channelId || !token) return null;
  const { data } = await getDb()
    .from('os_calendar_sync')
    .select('calendar_id, channel_token')
    .eq('channel_id', channelId)
    .maybeSingle();
  if (!data || data.channel_token !== token) return null;
  return data.calendar_id;
}

type SessionForEvent = { id: string; starts_at: string; ends_at: string; modality: string; title: string };

/** Cria o evento da sessão no Google, com link do Meet quando for online. */
export async function createSessionEvent(session: SessionForEvent): Promise<{ eventId: string; meetUrl: string | null } | null> {
  const calendarId = primaryCalendarId();
  if (!calendarId) return null;
  const online = session.modality === 'online';
  const res = await googleFetch(
    `/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=${online ? 1 : 0}`,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: session.title,
        description: 'Agendado pelo Matheus OS.',
        start: { dateTime: session.starts_at },
        end: { dateTime: session.ends_at },
        transparency: 'opaque',
        visibility: 'private',
        extendedProperties: { private: { os_session_id: session.id, source: 'matheus-os' } },
        ...(online
          ? { conferenceData: { createRequest: { requestId: session.id, conferenceSolutionKey: { type: 'hangoutsMeet' } } } }
          : {}),
      }),
    },
  );
  const body = (await res.json()) as GoogleEvent & { error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message ?? `google_evento_${res.status}`);

  // Grava já na cópia local, para não esperar a notificação nem gerar conflito consigo mesma
  await getDb().from('os_calendar_busy').upsert(
    {
      calendar_id: calendarId,
      google_event_id: body.id,
      starts_at: session.starts_at,
      ends_at: session.ends_at,
      os_session_id: session.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'calendar_id,google_event_id' },
  );
  return { eventId: body.id, meetUrl: body.hangoutLink ?? null };
}

export async function moveSessionEvent(eventId: string, startsAt: string, endsAt: string) {
  const calendarId = primaryCalendarId();
  if (!calendarId) return;
  const res = await googleFetch(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ start: { dateTime: startsAt }, end: { dateTime: endsAt } }),
  });
  if (!res.ok) throw new Error(`google_mover_${res.status}`);
  await getDb()
    .from('os_calendar_busy')
    .update({ starts_at: startsAt, ends_at: endsAt, updated_at: new Date().toISOString() })
    .eq('calendar_id', calendarId)
    .eq('google_event_id', eventId);
}

export async function deleteSessionEvent(eventId: string) {
  const calendarId = primaryCalendarId();
  if (!calendarId) return;
  const res = await googleFetch(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`google_apagar_${res.status}`);
  await getDb().from('os_calendar_busy').delete().eq('calendar_id', calendarId).eq('google_event_id', eventId);
}
