import { NextResponse } from 'next/server';
import { availableSlots, bookSession, BookingError } from '@/lib/os/booking';
import { audit, getDb, loadSettings, toE164 } from '@/lib/os/db';
import { formatDateLong, timeInZone } from '@/lib/os/time';

// Reserva pelo link público (sessão de diagnóstico de quem ainda não é paciente).
// Pede só o necessário: nome, WhatsApp e consentimento.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    start?: string;
    name?: string;
    whatsapp?: string;
    consent?: boolean;
    key?: string;
    website?: string; // armadilha para robôs: humano deixa vazio
  };
  if (body.website) return NextResponse.json({ ok: true });

  const name = (body.name ?? '').trim().slice(0, 120);
  const phone = toE164(body.whatsapp);
  const start = body.start ? new Date(body.start) : null;
  if (!name || !phone || phone.length < 12 || !start || Number.isNaN(start.getTime()) || body.consent !== true || !body.key) {
    return NextResponse.json({ ok: false, error: 'Preencha nome, WhatsApp e aceite o uso dos dados.' }, { status: 400 });
  }

  try {
    const settings = await loadSettings();
    if (!settings.publicBookingEnabled) {
      return NextResponse.json({ ok: false, error: 'O agendamento online está pausado.' }, { status: 409 });
    }
    // O horário precisa estar entre os oferecidos (jornada, antecedência, intervalo)
    const offered = await availableSlots({ settings });
    if (!offered.some((s) => s.start.getTime() === start.getTime())) {
      return NextResponse.json({ ok: false, error: 'Esse horário não está mais disponível. Escolha outro.' }, { status: 409 });
    }

    const session = await bookSession({
      startsAt: start,
      idempotencyKey: `publico:${body.key}`,
      source: 'link_publico',
      kind: 'diagnostico',
      contactName: name,
      contactWhatsapp: phone,
      requireFreshSync: true,
    });

    // Vira lead no CRM, sem duplicar pelo telefone
    const db = getDb();
    const { data: lead } = await db.from('crm_leads').select('id').eq('phone', phone).maybeSingle();
    if (!lead) {
      const { data: stage } = await db.from('crm_stages').select('id').eq('kind', 'open').order('position').limit(1).maybeSingle();
      await db.from('crm_leads').insert({
        name,
        phone,
        source: 'Agendamento online',
        stage_id: stage?.id ?? null,
        next_action: 'Sessão de diagnóstico',
        next_action_at: session.starts_at,
      });
    }
    await audit('publico', 'agendou_diagnostico', 'sessao', session.id);

    const when = new Date(session.starts_at);
    return NextResponse.json({
      ok: true,
      when: `${formatDateLong(when, settings.timezone)}, às ${timeInZone(when, settings.timezone)}`,
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    }
    console.error('[os-public-book] falhou', (error as Error).message);
    return NextResponse.json({ ok: false, error: 'Não foi possível agendar agora. Tente de novo em instantes.' }, { status: 500 });
  }
}
