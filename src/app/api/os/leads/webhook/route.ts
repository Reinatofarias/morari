import { NextResponse } from 'next/server';
import { ingestLead, isValidLeadsToken, parseInboundLead } from '@/lib/os/leads-inbound';
import { sendPush } from '@/lib/os/push';

// Recebe leads de fora (Waalaxy "CRM Sync" por webhook, n8n, formulários).
// Endereço: /api/os/leads/webhook?token=...&origem=linkedin
// Aceita um objeto ou uma lista (até 200). Entrada não confiável: token conferido antes de tudo.
export async function POST(request: Request) {
  const url = new URL(request.url);
  const token = request.headers.get('x-os-token') ?? url.searchParams.get('token');
  if (!isValidLeadsToken(token)) return NextResponse.json({ ok: false }, { status: 401 });
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'json_invalido' }, { status: 400 });
  }
  const origin = url.searchParams.get('origem') ?? 'webhook';
  const items = (Array.isArray(payload) ? payload : [payload]).slice(0, 200);
  let created = 0;
  let updated = 0;
  let invalid = 0;
  for (const item of items) {
    const lead = parseInboundLead(item);
    if (!lead) {
      invalid += 1;
      continue;
    }
    try {
      const r = await ingestLead(lead, origin);
      if (r.created) created += 1;
      else updated += 1;
    } catch (error) {
      console.error('[os-leads] webhook', (error as Error).message);
      invalid += 1;
    }
  }
  if (created) await sendPush('mensagens', { title: 'Novos leads', body: `${created} lead(s) chegaram por ${origin}.`, url: '/os/leads', tag: 'leads-webhook' });
  return NextResponse.json({ ok: true, created, updated, invalid });
}
