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
