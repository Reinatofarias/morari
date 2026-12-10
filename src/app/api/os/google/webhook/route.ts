import { NextResponse } from 'next/server';
import { claimWebhookEvent } from '@/lib/os/db';
import { calendarForNotification, syncCalendar } from '@/lib/os/google';

// Notificação de mudança do Google Agenda. O corpo vem vazio: o que importa são
// os cabeçalhos. Só aceita canais abertos pelo OS (id + token conferidos no banco).
export async function POST(request: Request) {
  const channelId = request.headers.get('x-goog-channel-id');
  const token = request.headers.get('x-goog-channel-token');
  const state = request.headers.get('x-goog-resource-state');
  const messageNumber = request.headers.get('x-goog-message-number');

  const calendarId = await calendarForNotification(channelId, token);
  if (!calendarId) return NextResponse.json({ ok: false }, { status: 403 });
  if (state === 'sync') return NextResponse.json({ ok: true });

  // Notificação repetida não roda de novo
  if (messageNumber && !(await claimWebhookEvent('google', `${channelId}:${messageNumber}`))) {
    return NextResponse.json({ ok: true, repeated: true });
  }

  try {
    const result = await syncCalendar(calendarId);
    return NextResponse.json({ ok: true, changed: result.changed });
  } catch (error) {
    console.error('[os-google-webhook] sincronização falhou', (error as Error).message);
    // 500 faz o Google tentar de novo; a reconciliação periódica também cobre
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
