import { NextResponse } from 'next/server';
import { getDb } from '@/lib/os/db';
import { handleInbound } from '@/lib/os/secretary';
import { isValidSignature, parseWebhook, verifyToken } from '@/lib/os/whatsapp';

// Verificação do webhook pela Meta
export async function GET(request: Request) {
  const url = new URL(request.url);
  const expected = verifyToken();
  if (expected && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === expected) {
    return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('forbidden', { status: 403 });
}

const STATUS_MAP = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' } as const;

// Mensagens e status. Entrada não confiável: assinatura conferida antes de tudo.
export async function POST(request: Request) {
  const raw = await request.text();
  if (!isValidSignature(raw, request.headers.get('x-hub-signature-256'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { messages, statuses } = parseWebhook(payload);
  const db = getDb();

  for (const s of statuses) {
    await db
      .from('os_messages')
      .update({ status: STATUS_MAP[s.status] ?? 'enviada', ...(s.error ? { error: s.error } : {}) })
      .eq('external_id', s.externalId);
  }

  let failed = 0;
  for (const m of messages) {
    try {
      await handleInbound(m);
    } catch (error) {
      failed++;
      console.error('[os-whatsapp-webhook] falha ao tratar mensagem', (error as Error).message);
    }
  }
  // 500 faz a Meta reenviar; mensagens já processadas são ignoradas pelo ID
  return NextResponse.json({ ok: failed === 0 }, { status: failed > 0 ? 500 : 200 });
}
