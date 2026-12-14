import { NextResponse } from 'next/server';
import { getDb } from '@/lib/os/db';
import { evolutionConfig, isValidEvolutionSecret, parseEvolutionWebhook } from '@/lib/os/evolution';
import { handleInbound } from '@/lib/os/secretary';

const STATUS_MAP = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' } as const;

// Webhook da Evolution API (PC do consultório). Entrada não confiável:
// o segredo do cabeçalho x-os-secret é conferido antes de tudo.
export async function POST(request: Request) {
  if (!isValidEvolutionSecret(request.headers.get('x-os-secret'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { instance, messages, statuses, connection } = parseEvolutionWebhook(payload);
  if (instance && instance !== evolutionConfig()?.instance) {
    return NextResponse.json({ ok: true, ignored: 'outra_instancia' });
  }
  if (connection) console.info('[os-evolution] conexão do WhatsApp:', connection);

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
      console.error('[os-evolution] falha ao tratar mensagem', (error as Error).message);
    }
  }
  // Mensagens já processadas são ignoradas pelo ID se a Evolution reenviar
  return NextResponse.json({ ok: failed === 0 }, { status: failed > 0 ? 500 : 200 });
}
