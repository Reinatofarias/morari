import { NextResponse } from 'next/server';
import { availableSlots } from '@/lib/os/booking';
import { getDb, loadSettings } from '@/lib/os/db';
import { dateKeyInZone, timeInZone } from '@/lib/os/time';

// Horários livres para o link público. Só devolve início e fim: nunca nomes,
// motivos ou detalhes de eventos.
export async function GET(request: Request) {
  try {
    const settings = await loadSettings();
    if (!settings.publicBookingEnabled) return NextResponse.json({ status: 'fechado', slots: [] });

    const { data: syncs } = await getDb().from('os_calendar_sync').select('last_synced_at');
    const limit = Date.now() - settings.syncMaxAgeMinutes * 60000;
    const fresh = (syncs ?? []).length > 0 && (syncs ?? []).every((s) => s.last_synced_at && new Date(s.last_synced_at).getTime() >= limit);
    if (!fresh) return NextResponse.json({ status: 'atualizando', slots: [] });

    const url = new URL(request.url);
    const days = Math.min(Number(url.searchParams.get('days') ?? 14) || 14, settings.bookingHorizonDays);
    const slots = await availableSlots({ settings, days });
    return NextResponse.json({
      status: 'aberto',
      timezone: settings.timezone,
      slots: slots.map((s) => ({
        start: s.start.toISOString(),
        date: dateKeyInZone(s.start, settings.timezone),
        time: timeInZone(s.start, settings.timezone),
      })),
    });
  } catch (error) {
    console.error('[os-public-slots] falhou', (error as Error).message);
    return NextResponse.json({ status: 'atualizando', slots: [] }, { status: 503 });
  }
}
