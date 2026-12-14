import { NextResponse } from 'next/server';
import { invoiceStatusFromEvent, safeEqual } from '@/lib/os/asaas';
import { applyAsaasPayment } from '@/lib/os/billing';
import { getDb } from '@/lib/os/db';

// Webhook do Asaas. Autenticado pelo cabeçalho asaas-access-token (= ASAAS_WEBHOOK_TOKEN).
// Entrega "pelo menos uma vez": o id do evento é gravado e evento repetido não roda de novo.
// Responde 200 sempre que o evento foi tratado ou não interessa, para a fila do Asaas não pausar.
export async function POST(request: Request) {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN?.trim() ?? '';
  const received = request.headers.get('asaas-access-token') ?? '';
  if (!expected || !safeEqual(received, expected)) return NextResponse.json({ ok: false }, { status: 401 });

  let body: { id?: string; event?: string; payment?: { id?: string; status?: string; deleted?: boolean; externalReference?: string | null } };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'json' }, { status: 400 });
  }
  const { id: eventId, event, payment } = body;
  if (!eventId || !event?.startsWith('PAYMENT_') || !payment?.id) return NextResponse.json({ ok: true, ignored: true });

  const db = getDb();
  const { data: seen } = await db.from('os_webhook_events').select('event_id').eq('provider', 'asaas').eq('event_id', eventId).maybeSingle();
  if (seen) return NextResponse.json({ ok: true, repeated: true });

  try {
    let { data: invoice } = await db.from('os_invoices').select('id, status, asaas_payment_id, asaas_environment').eq('asaas_payment_id', payment.id).maybeSingle();
    const ref = payment.externalReference?.match(/^os-invoice:([0-9a-f-]{36})$/)?.[1];
    if (!invoice && ref) {
      ({ data: invoice } = await db.from('os_invoices').select('id, status, asaas_payment_id, asaas_environment').eq('id', ref).maybeSingle());
    }
    if (invoice) {
      const deleted = event === 'PAYMENT_DELETED' || Boolean(payment.deleted);
      await applyAsaasPayment(
        invoice,
        { incoming: invoiceStatusFromEvent(event, payment.status), asaasStatus: payment.status ?? event, deleted },
        `webhook:${event}`,
      );
    }
    // Só grava o evento depois de tratado: se algo falhar, o Asaas tenta de novo
    await db.from('os_webhook_events').insert({ provider: 'asaas', event_id: eventId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[os-asaas-webhook] falhou', (error as Error).message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
