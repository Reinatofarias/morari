/* eslint-disable @typescript-eslint/no-explicit-any */
// Cliente do Asaas (cobrança). Só roda no servidor.
// O ambiente vem do prefixo da chave: $aact_hmlg_ = sandbox, $aact_prod_ = produção.
// Chave de produção só é usada no deploy de produção: preview e local nunca emitem cobrança real.

export type AsaasEnvironment = 'sandbox' | 'producao';

export type AsaasConfig = { apiKey: string; environment: AsaasEnvironment; baseUrl: string };

export type AsaasPayment = {
  id: string;
  status: string;
  value: number;
  dueDate: string;
  invoiceUrl?: string;
  externalReference?: string | null;
  deleted?: boolean;
};

export type AsaasState = { ok: true; config: AsaasConfig } | { ok: false; reason: string };

export function environmentFromKey(key: string): AsaasEnvironment | null {
  if (key.startsWith('$aact_hmlg_')) return 'sandbox';
  if (key.startsWith('$aact_prod_')) return 'producao';
  return null;
}

/** Lê a configuração e diz por que a emissão está desligada, quando estiver. */
export function asaasState(env: Record<string, string | undefined> = process.env): AsaasState {
  const apiKey = env.ASAAS_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: 'Falta a variável ASAAS_API_KEY neste ambiente.' };
  const environment = environmentFromKey(apiKey);
  if (!environment) return { ok: false, reason: 'A chave do Asaas não tem um formato conhecido.' };
  if (environment === 'producao' && env.VERCEL_ENV !== 'production') {
    return { ok: false, reason: 'Chave de produção só emite no site oficial. Use uma chave de sandbox para testar.' };
  }
  const baseUrl = environment === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
  return { ok: true, config: { apiKey, environment, baseUrl } };
}

/** Situação do Asaas → situação da cobrança no OS. null = não muda nada. */
export function invoiceStatusFromAsaas(asaasStatus: string, deleted = false): 'enviada' | 'paga' | 'vencida' | 'cancelada' | null {
  if (deleted) return 'cancelada';
  switch (asaasStatus) {
    case 'PENDING':
    case 'AWAITING_RISK_ANALYSIS':
      return 'enviada';
    case 'RECEIVED':
    case 'CONFIRMED':
    case 'RECEIVED_IN_CASH':
      return 'paga';
    case 'OVERDUE':
      return 'vencida';
    case 'REFUNDED':
    case 'REFUND_REQUESTED':
    case 'CHARGEBACK_REQUESTED':
    case 'CHARGEBACK_DISPUTE':
      return 'cancelada';
    default:
      return null;
  }
}

/** Evento do webhook → situação no OS (eventos que não mudam a cobrança devolvem null). */
export function invoiceStatusFromEvent(event: string, paymentStatus: string | undefined): 'enviada' | 'paga' | 'vencida' | 'cancelada' | null {
  switch (event) {
    case 'PAYMENT_RECEIVED':
    case 'PAYMENT_CONFIRMED':
      return 'paga';
    case 'PAYMENT_OVERDUE':
      return 'vencida';
    case 'PAYMENT_DELETED':
    case 'PAYMENT_REFUNDED':
      return 'cancelada';
    case 'PAYMENT_RESTORED':
    case 'PAYMENT_UPDATED':
      return paymentStatus ? invoiceStatusFromAsaas(paymentStatus) : null;
    default:
      return null;
  }
}

type InvoiceStatus = 'aprovada' | 'enviada' | 'paga' | 'vencida' | 'cancelada';

/**
 * Próxima situação da cobrança diante de uma notícia do Asaas. null = ignorar.
 * Cancelada no OS não volta; paga só sai de "paga" por estorno.
 */
export function nextInvoiceStatus(current: InvoiceStatus, incoming: Exclude<InvoiceStatus, 'aprovada'> | null): InvoiceStatus | null {
  if (!incoming || incoming === current || current === 'cancelada') return null;
  if (current === 'paga' && incoming !== 'cancelada') return null;
  return incoming;
}

/** Só dígitos; aceita CPF (11) ou CNPJ (14). */
export function normalizeCpfCnpj(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length === 11 || digits.length === 14 ? digits : null;
}

/** Confere o token do webhook sem vazar tempo de comparação. */
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export class AsaasError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(config: AsaasConfig, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${config.baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'matheus-os',
      access_token: config.apiKey,
      ...(init.headers ?? {}),
    },
    cache: 'no-store',
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const detail = Array.isArray(body?.errors) ? body.errors.map((e: { description?: string }) => e.description).join('; ') : '';
    throw new AsaasError(detail || `Asaas respondeu ${res.status}`, res.status);
  }
  return body as T;
}

export async function findCustomer(config: AsaasConfig, externalReference: string): Promise<string | null> {
  const r = await call<{ data: { id: string; deleted?: boolean }[] }>(config, `/customers?externalReference=${encodeURIComponent(externalReference)}`);
  return r.data.find((c) => !c.deleted)?.id ?? null;
}

export async function createCustomer(
  config: AsaasConfig,
  input: { name: string; cpfCnpj: string; email?: string | null; mobilePhone?: string | null; externalReference: string },
): Promise<string> {
  const r = await call<{ id: string }>(config, '/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      cpfCnpj: input.cpfCnpj,
      email: input.email ?? undefined,
      mobilePhone: input.mobilePhone?.replace(/^\+55/, '').replace(/\D/g, '') || undefined,
      externalReference: input.externalReference,
      notificationDisabled: true, // o OS avisa o paciente; o Asaas não manda e-mail/SMS por conta própria
    }),
  });
  return r.id;
}

/** Cobrança já criada para esta referência (recupera uma emissão interrompida). */
export async function findPaymentByReference(config: AsaasConfig, externalReference: string): Promise<AsaasPayment | null> {
  const r = await call<{ data: AsaasPayment[] }>(config, `/payments?externalReference=${encodeURIComponent(externalReference)}`);
  return r.data.find((p) => !p.deleted) ?? null;
}

export async function createPayment(
  config: AsaasConfig,
  input: { customer: string; valueCents: number; dueDate: string; description: string; externalReference: string },
): Promise<AsaasPayment> {
  return call<AsaasPayment>(config, '/payments', {
    method: 'POST',
    body: JSON.stringify({
      customer: input.customer,
      billingType: 'UNDEFINED', // o paciente escolhe Pix, boleto ou cartão na fatura
      value: input.valueCents / 100,
      dueDate: input.dueDate,
      description: input.description,
      externalReference: input.externalReference,
    }),
  });
}

export async function getPayment(config: AsaasConfig, id: string): Promise<AsaasPayment> {
  return call<AsaasPayment>(config, `/payments/${encodeURIComponent(id)}`);
}

export async function deletePayment(config: AsaasConfig, id: string): Promise<void> {
  await call(config, `/payments/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export type AsaasEventKind = 'cobranca' | 'nota_fiscal' | 'transferencia' | 'conta' | 'antecipacao' | 'outro';

export type AsaasEventInfo = {
  kind: AsaasEventKind;
  objectId: string | null;
  status: string | null;
  valueCents: number | null;
  paymentId: string | null; // cobrança relacionada (nota fiscal, antecipação)
  summary: string; // frase curta para a tela
  alert: boolean; // merece uma pendência para o Matheus
};

const cents = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : null);
const brl = (c: number | null) => (c === null ? '' : ` de ${(c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`);

const EVENT_TEXT: Record<string, string> = {
  PAYMENT_CREATED: 'Cobrança criada',
  PAYMENT_UPDATED: 'Cobrança alterada',
  PAYMENT_CONFIRMED: 'Pagamento confirmado',
  PAYMENT_RECEIVED: 'Pagamento recebido',
  PAYMENT_OVERDUE: 'Cobrança vencida',
  PAYMENT_DELETED: 'Cobrança removida',
  PAYMENT_RESTORED: 'Cobrança restaurada',
  PAYMENT_REFUNDED: 'Cobrança estornada',
  PAYMENT_CHARGEBACK_REQUESTED: 'Chargeback pedido',
  INVOICE_CREATED: 'Nota fiscal agendada',
  INVOICE_UPDATED: 'Nota fiscal alterada',
  INVOICE_SYNCHRONIZED: 'Nota fiscal enviada à prefeitura',
  INVOICE_AUTHORIZED: 'Nota fiscal emitida',
  INVOICE_PROCESSING_CANCELLATION: 'Cancelando nota fiscal',
  INVOICE_CANCELED: 'Nota fiscal cancelada',
  INVOICE_CANCELLATION_DENIED: 'Cancelamento da nota fiscal negado',
  INVOICE_ERROR: 'Erro na nota fiscal',
  TRANSFER_CREATED: 'Transferência criada',
  TRANSFER_PENDING: 'Transferência pendente',
  TRANSFER_IN_BANK_PROCESSING: 'Transferência em processamento no banco',
  TRANSFER_BLOCKED: 'Transferência bloqueada',
  TRANSFER_DONE: 'Transferência concluída',
  TRANSFER_FAILED: 'Transferência falhou',
  TRANSFER_CANCELLED: 'Transferência cancelada',
  BILL_CREATED: 'Pagamento de conta criado',
  BILL_PENDING: 'Pagamento de conta pendente',
  BILL_BANK_PROCESSING: 'Pagamento de conta em processamento',
  BILL_PAID: 'Conta paga',
  BILL_CANCELLED: 'Pagamento de conta cancelado',
  BILL_FAILED: 'Pagamento de conta falhou',
  BILL_REFUNDED: 'Pagamento de conta estornado',
  RECEIVABLE_ANTICIPATION_SCHEDULED: 'Antecipação agendada',
  RECEIVABLE_ANTICIPATION_PENDING: 'Antecipação em análise',
  RECEIVABLE_ANTICIPATION_CREDITED: 'Antecipação creditada',
  RECEIVABLE_ANTICIPATION_DEBITED: 'Antecipação debitada',
  RECEIVABLE_ANTICIPATION_DENIED: 'Antecipação negada',
  RECEIVABLE_ANTICIPATION_OVERDUE: 'Antecipação vencida',
  RECEIVABLE_ANTICIPATION_CANCELLED: 'Antecipação cancelada',
};

const ALERT_EVENTS = new Set([
  'PAYMENT_CHARGEBACK_REQUESTED',
  'INVOICE_ERROR',
  'INVOICE_CANCELLATION_DENIED',
  'TRANSFER_FAILED',
  'TRANSFER_BLOCKED',
  'BILL_FAILED',
  'RECEIVABLE_ANTICIPATION_DENIED',
  'RECEIVABLE_ANTICIPATION_OVERDUE',
]);

/** Traduz qualquer evento do webhook do Asaas para o registro do OS. */
export function describeAsaasEvent(body: Record<string, any>): AsaasEventInfo {
  const event = String(body.event ?? '');
  const text = EVENT_TEXT[event] ?? event.toLowerCase().replace(/_/g, ' ');
  const alert = ALERT_EVENTS.has(event);
  if (event.startsWith('PAYMENT_') && body.payment) {
    const p = body.payment;
    const v = cents(p.value);
    return { kind: 'cobranca', objectId: p.id ?? null, status: p.status ?? null, valueCents: v, paymentId: p.id ?? null, summary: `${text}${brl(v)}`, alert };
  }
  if (event.startsWith('INVOICE_') && body.invoice) {
    const i = body.invoice;
    const v = cents(i.value);
    const extra = event === 'INVOICE_ERROR' && i.statusDescription ? `: ${i.statusDescription}` : i.number ? ` nº ${i.number}` : '';
    return { kind: 'nota_fiscal', objectId: i.id ?? null, status: i.status ?? null, valueCents: v, paymentId: i.payment ?? null, summary: `${text}${extra}${brl(v)}`, alert };
  }
  if (event.startsWith('TRANSFER_') && body.transfer) {
    const t = body.transfer;
    const v = cents(t.value);
    const extra = t.failReason ? ` (${t.failReason})` : '';
    return { kind: 'transferencia', objectId: t.id ?? null, status: t.status ?? null, valueCents: v, paymentId: null, summary: `${text}${brl(v)}${extra}`, alert };
  }
  if (event.startsWith('BILL_') && body.bill) {
    const b = body.bill;
    const v = cents(b.value);
    const reasons = Array.isArray(b.failReasons) && b.failReasons.length ? ` (${b.failReasons.join('; ')})` : '';
    return { kind: 'conta', objectId: b.id ?? null, status: b.status ?? null, valueCents: v, paymentId: null, summary: `${text}${brl(v)}${reasons}`, alert };
  }
  if (event.startsWith('RECEIVABLE_ANTICIPATION_') && body.anticipation) {
    const a = body.anticipation;
    const v = cents(a.netValue ?? a.totalValue);
    const extra = a.denialObservation ? ` (${a.denialObservation})` : '';
    return { kind: 'antecipacao', objectId: a.id ?? null, status: a.status ?? null, valueCents: v, paymentId: a.payment ?? null, summary: `${text}${brl(v)}${extra}`, alert };
  }
  return { kind: 'outro', objectId: null, status: null, valueCents: null, paymentId: null, summary: text || 'Evento do Asaas', alert: false };
}
