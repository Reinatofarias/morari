import { NextResponse } from 'next/server';
import { instagramVerifyToken, parseInstagramWebhook, verifyInstagramSignature } from '@/lib/os/instagram';
import { handleInstagramComment, handleInstagramMessage } from '@/lib/os/instagram-inbound';

// Webhook do Instagram (app da Meta). Entrada não confiável:
// GET = verificação do painel da Meta; POST = eventos, com assinatura conferida antes de tudo.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = instagramVerifyToken();
  if (url.searchParams.get('hub.mode') === 'subscribe' && token && url.searchParams.get('hub.verify_token') === token) {
    return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('forbidden', { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyInstagramSignature(raw, request.headers.get('x-hub-signature-256'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const { comments, messages } = parseInstagramWebhook(payload);
  const result: string[] = [];
  for (const c of comments) {
    try {
      result.push(await handleInstagramComment(c));
    } catch (error) {
      console.error('[os-instagram] comentário', (error as Error).message);
      result.push('erro');
    }
  }
  for (const m of messages) {
    try {
      result.push(await handleInstagramMessage(m));
    } catch (error) {
      console.error('[os-instagram] mensagem', (error as Error).message);
      result.push('erro');
    }
  }
  // 200 sempre que a assinatura confere: a Meta reenvia em erro e o OS já evita duplicar
  return NextResponse.json({ ok: true, result });
}
