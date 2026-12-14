import { NextResponse } from 'next/server';
import { sendPush } from '@/lib/os/push';
import { describeAsaasEvent, invoiceStatusFromEvent, safeEqual } from '@/lib/os/asaas';
import { applyAsaasPayment } from '@/lib/os/billing';
import { createTask, getDb } from '@/lib/os/db';

// Webhook do Asaas. Autenticado pelo cabeçalho asaas-access-token (= ASAAS_WEBHOOK_TOKEN).
// Recebe cobranças, notas fiscais, transferências, pague contas e antecipações.
// Todo evento fica registrado em os_asaas_events (uma linha por id de evento: repetido não roda de novo).
// Responde 200 a tudo que foi tratado ou não interessa, para a fila do Asaas não pausar.
const INVOICE_COLUMNS = 'id, status, asaas_payment_id, asaas_environment';

export async function POST(request: Request) {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN?.trim() ?? '';
  const received = request.headers.get('asaas-access-token') ?? '';
  if (!expected || !safeEqual(received, expected)) return NextResponse.json({ ok: false }, { status: 401 });

  let body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'json' }, { status: 400 });
  }
  const eventId = typeof body.id === 'string' ? body.id : '';
  const event = typeof body.event === 'string' ? body.event : '';
  if (!eventId || !event) return NextResponse.json({ ok: true, ignored: true });

  const db = getDb();
  const info = describeAsaasEvent(body);

  // 1. Registra (e trava) o evento
  const { data: logged, error: logError } = await db
    .from('os_asaas_events')
    .upsert(
      { event_id: eventId, event, kind: info.kind, object_id: info.objectId, status: info.status, value_cents: info.valueCents, summary: info.summary, alert: info.alert },
      { onConflict: 'event_id', ignoreDuplicates: true },
    )
    .select('id');
  let logId: number | null = null;
  if (!logError) {
    if (!logged?.length) return NextResponse.json({ ok: true, repeated: true });
    logId = logged[0].id;
  } else {
    // Tabela ainda não criada: cai na idempotência antiga
    const { data: seen } = await db.from('os_webhook_events').select('event_id').eq('provider', 'asaas').eq('event_id', eventId).maybeSingle();
    if (seen) return NextResponse.json({ ok: true, repeated: true });
  }

  try {
    // 2. Acha a cobrança do OS relacionada, se houver
    let invoice: { id: string; status: string; asaas_payment_id: string | null; asaas_environment: string | null } | null = null;
    if (info.paymentId) {
      ({ data: invoice } = await db.from('os_invoices').select(INVOICE_COLUMNS).eq('asaas_payment_id', info.paymentId).maybeSingle());
    }
    const ref = String(body.payment?.externalReference ?? '').match(/^os-invoice:([0-9a-f-]{36})$/)?.[1];
    if (!invoice && ref) ({ data: invoice } = await db.from('os_invoices').select(INVOICE_COLUMNS).eq('id', ref).maybeSingle());

    // 3. Aplica o efeito
    if (info.kind === 'cobranca' && invoice) {
      const deleted = event === 'PAYMENT_DELETED' || Boolean(body.payment?.deleted);
      await applyAsaasPayment(invoice, { incoming: invoiceStatusFromEvent(event, body.payment?.status), asaasStatus: body.payment?.status ?? event, deleted }, `webhook:${event}`);
      if (event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') {
        await sendPush('financeiro', { title: 'Pagamento recebido', body: 'Toque para abrir o Financeiro.', url: '/os/financeiro', tag: 'financeiro' }, { dedupeKey: `pago:${invoice.id}` });
      }
    }
    if (info.kind === 'nota_fiscal' && invoice) {
      const nf = body.invoice ?? {};
      await db
        .from('os_invoices')
        .update({ nf_id: nf.id ?? null, nf_status: nf.status ?? null, nf_number: nf.number ?? null, nf_pdf_url: nf.pdfUrl ?? null })
        .eq('id', invoice.id);
    }
    if (info.alert) {
      await createTask({ kind: 'cobranca', title: `Asaas: ${info.summary}`, detail: 'Veja os detalhes no painel do Asaas.', priority: 'urgente', dedupeKey: `asaas:${eventId}` });
    }
    if (logId !== null && invoice) await db.from('os_asaas_events').update({ invoice_id: invoice.id }).eq('id', logId);
    if (logId === null) await db.from('os_webhook_events').insert({ provider: 'asaas', event_id: eventId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[os-asaas-webhook] falhou', (error as Error).message);
    // Desfaz o registro para o Asaas tentar de novo
    if (logId !== null) await db.from('os_asaas_events').delete().eq('id', logId);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
