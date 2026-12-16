import { planFollowups, runDueFollowups } from '@/lib/os/followup';
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { getDb } from '@/lib/os/db';
import { ensureWatch, flagConflicts, isGoogleConfigured, syncCalendar, watchedCalendarIds } from '@/lib/os/google';
import { sendReminders } from '@/lib/os/secretary';
import { notifyUpcomingSessions } from '@/lib/os/push';
import { dailySummaryIfDue } from '@/lib/os/notify-pro';
import { refreshInstagramTokenIfDue } from '@/lib/os/instagram';

// Rotina periódica. Chamada a cada 5 min pelo pg_cron do Supabase e a cada 15 min
// pelo Vercel Schedules (vercel.json, "os-cron"; o plano Hobby não permite menos)
// ou por outro agendador externo, com o cabeçalho Authorization: Bearer CRON_SECRET.
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const header = request.headers.get('authorization') ?? '';
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

function baseUrl(request: Request) {
  return process.env.OS_PUBLIC_URL?.trim() || new URL(request.url).origin;
}

async function run(request: Request) {
  if (!authorized(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const report: Record<string, unknown> = {};
  const db = getDb();

  // 1. Google: reconciliação e renovação do canal
  if (await isGoogleConfigured()) {
    for (const calendarId of await watchedCalendarIds()) {
      try {
        report[`sync:${calendarId}`] = await syncCalendar(calendarId);
        await ensureWatch(calendarId, baseUrl(request));
      } catch (error) {
        report[`erro:${calendarId}`] = (error as Error).message;
      }
    }
  } else {
    report.google = 'nao_configurado';
  }

  // 2. Conflitos com bloqueios
  report.conflitos = await flagConflicts();

  // 3. Propostas vencidas: a sessão original nunca é tocada
  const { data: expired } = await db
    .from('os_sessions')
    .update({ status: 'cancelada', cancel_reason: 'proposta_expirada' })
    .eq('status', 'proposta')
    .lt('proposal_expires_at', new Date().toISOString())
    .select('id');
  report.propostas_expiradas = expired?.length ?? 0;

  // 4. Lembretes
  try {
    report.lembretes = await sendReminders();
  } catch (error) {
    report.lembretes = (error as Error).message;
  }

  // 5. Aviso no celular: sessão começando
  report.avisos_sessao = await notifyUpcomingSessions();

  // 6. Resumo do dia no WhatsApp do profissional
  try {
    report.resumo_diario = await dailySummaryIfDue();
  } catch (error) {
    report.resumo_diario = (error as Error).message;
  }

  // 7. Token do Instagram: renova antes de vencer (60 dias)
  try {
    report.instagram = await refreshInstagramTokenIfDue();
  } catch (error) {
    report.instagram = (error as Error).message;
  }

  // 8. Follow-up dos agentes: agenda as próximas retomadas e envia as que venceram
  try {
    report.followups_agendados = await planFollowups();
    report.followups = await runDueFollowups();
  } catch (error) {
    report.followups = (error as Error).message;
  }

  return NextResponse.json({ ok: true, report });
}

export const GET = run;
export const POST = run;
