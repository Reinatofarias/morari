import { describe, expect, it } from 'vitest';
import { asaasState, environmentFromKey, invoiceStatusFromAsaas, invoiceStatusFromEvent, nextInvoiceStatus, normalizeCpfCnpj, safeEqual } from '../asaas';
import { computeInvoice, packageCharge, summarizeInvoices, type PriceRule, type SessionForBilling } from '../finance';

describe('Asaas: ambiente', () => {
  it('detecta sandbox e produção pelo prefixo da chave', () => {
    expect(environmentFromKey('$aact_hmlg_abc')).toBe('sandbox');
    expect(environmentFromKey('$aact_prod_abc')).toBe('producao');
    expect(environmentFromKey('xyz')).toBeNull();
  });

  it('chave de produção não emite fora do deploy de produção', () => {
    expect(asaasState({ ASAAS_API_KEY: '$aact_prod_x', VERCEL_ENV: 'preview' }).ok).toBe(false);
    expect(asaasState({ ASAAS_API_KEY: '$aact_prod_x' }).ok).toBe(false);
    const prod = asaasState({ ASAAS_API_KEY: '$aact_prod_x', VERCEL_ENV: 'production' });
    expect(prod.ok && prod.config.baseUrl).toBe('https://api.asaas.com/v3');
    const sandbox = asaasState({ ASAAS_API_KEY: '$aact_hmlg_x', VERCEL_ENV: 'preview' });
    expect(sandbox.ok && sandbox.config.baseUrl).toBe('https://api-sandbox.asaas.com/v3');
    expect(asaasState({}).ok).toBe(false);
  });
});

describe('Asaas: situação da cobrança', () => {
  it('mapeia status e eventos', () => {
    expect(invoiceStatusFromAsaas('RECEIVED')).toBe('paga');
    expect(invoiceStatusFromAsaas('CONFIRMED')).toBe('paga');
    expect(invoiceStatusFromAsaas('OVERDUE')).toBe('vencida');
    expect(invoiceStatusFromAsaas('PENDING')).toBe('enviada');
    expect(invoiceStatusFromAsaas('PENDING', true)).toBe('cancelada');
    expect(invoiceStatusFromEvent('PAYMENT_RECEIVED', 'RECEIVED')).toBe('paga');
    expect(invoiceStatusFromEvent('PAYMENT_OVERDUE', 'OVERDUE')).toBe('vencida');
    expect(invoiceStatusFromEvent('PAYMENT_DELETED', 'PENDING')).toBe('cancelada');
    expect(invoiceStatusFromEvent('PAYMENT_CREATED', 'PENDING')).toBeNull();
  });

  it('não volta atrás: paga só sai por estorno, cancelada não muda', () => {
    expect(nextInvoiceStatus('enviada', 'paga')).toBe('paga');
    expect(nextInvoiceStatus('vencida', 'paga')).toBe('paga');
    expect(nextInvoiceStatus('paga', 'vencida')).toBeNull();
    expect(nextInvoiceStatus('paga', 'cancelada')).toBe('cancelada');
    expect(nextInvoiceStatus('cancelada', 'paga')).toBeNull();
    expect(nextInvoiceStatus('enviada', 'enviada')).toBeNull();
  });

  it('valida CPF/CNPJ e compara token', () => {
    expect(normalizeCpfCnpj('123.456.789-01')).toBe('12345678901');
    expect(normalizeCpfCnpj('12.345.678/0001-90')).toBe('12345678000190');
    expect(normalizeCpfCnpj('123')).toBeNull();
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('', '')).toBe(false);
  });
});

describe('Pacote de sessões', () => {
  it('cobra o primeiro pacote no mês em que começa e o próximo quando o saldo acaba', () => {
    expect(packageCharge(4, 0, 0, false)).toEqual({ toCharge: 1, balance: 4 });
    expect(packageCharge(4, 0, 3, false)).toEqual({ toCharge: 1, balance: 1 });
    expect(packageCharge(4, 3, 1, true)).toEqual({ toCharge: 0, balance: 0 });
    expect(packageCharge(4, 4, 1, true)).toEqual({ toCharge: 1, balance: 3 });
    expect(packageCharge(4, 3, 6, true)).toEqual({ toCharge: 2, balance: 3 });
  });

  const rule: PriceRule = { billingMode: 'pacote', amountCents: 100000, sessionsIncluded: 4, extraSessionCents: null, chargeNoShow: false, validFrom: '2027-01-01', validTo: null };
  const s = (dateKey: string, status: SessionForBilling['status'] = 'realizada'): SessionForBilling => ({ id: dateKey, dateKey, status });

  it('computeInvoice usa o histórico para o saldo', () => {
    const jan = computeInvoice('2027-01-01', [s('2027-01-05'), s('2027-01-12'), s('2027-01-19')], [rule], '2027-02-01');
    expect(jan.totalCents).toBe(100000);
    expect(jan.info?.[0]).toContain('saldo de 1');
    const history = [s('2027-01-05'), s('2027-01-12'), s('2027-01-19')];
    const feb = computeInvoice('2027-02-01', [s('2027-02-02'), s('2027-02-09', 'falta')], [rule], '2027-03-01', history);
    expect(feb.totalCents).toBe(0); // usa o saldo; falta não conta sem contrato
    const mar = computeInvoice('2027-03-01', [s('2027-03-02')], [rule], '2027-04-01', [...history, s('2027-02-02')]);
    expect(mar.totalCents).toBe(100000);
  });

  it('pacote sem tamanho vira pendência', () => {
    const r = computeInvoice('2027-01-01', [s('2027-01-05')], [{ ...rule, sessionsIncluded: null }], '2027-02-01');
    expect(r.pendencies[0]).toMatch(/quantidade de sessões/);
  });
});

describe('Painel financeiro', () => {
  it('soma faturado, recebido, a receber e vencido por forma', () => {
    const r = summarizeInvoices([
      { status: 'paga', total_cents: 1000, billing_mode: 'avulso' },
      { status: 'enviada', total_cents: 2000, billing_mode: 'pacote' },
      { status: 'vencida', total_cents: 500, breakdown: { billingMode: 'assinatura' } },
      { status: 'cancelada', total_cents: 9999, billing_mode: 'avulso' },
    ]);
    expect(r.total).toEqual({ faturado: 3500, recebido: 1000, pendente: 2000, vencido: 500, quantidade: 3 });
    expect(r.byMode.get('assinatura')?.vencido).toBe(500);
    expect(r.delinquencyRate).toBeCloseTo(500 / 3500);
  });
});

describe('Asaas: outros eventos', () => {
  it('traduz nota fiscal, transferência, contas e antecipação', async () => {
    const { describeAsaasEvent } = await import('../asaas');
    const nf = describeAsaasEvent({ event: 'INVOICE_AUTHORIZED', invoice: { id: 'inv_1', status: 'AUTHORIZED', payment: 'pay_1', value: 300, number: '42' } });
    expect(nf).toMatchObject({ kind: 'nota_fiscal', paymentId: 'pay_1', valueCents: 30000, alert: false });
    expect(nf.summary).toContain('nº 42');
    const tr = describeAsaasEvent({ event: 'TRANSFER_FAILED', transfer: { id: 't1', value: 900, status: 'FAILED', failReason: 'conta inválida' } });
    expect(tr).toMatchObject({ kind: 'transferencia', alert: true });
    expect(tr.summary).toContain('conta inválida');
    expect(describeAsaasEvent({ event: 'BILL_PAID', bill: { id: 'b1', value: 50, status: 'PAID' } })).toMatchObject({ kind: 'conta', alert: false });
    expect(describeAsaasEvent({ event: 'RECEIVABLE_ANTICIPATION_DENIED', anticipation: { id: 'a1', netValue: 100, payment: 'pay_9' } })).toMatchObject({
      kind: 'antecipacao',
      paymentId: 'pay_9',
      alert: true,
    });
    expect(describeAsaasEvent({ event: 'ACCOUNT_STATUS_UPDATED' }).kind).toBe('outro');
    expect(describeAsaasEvent({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 12.5, status: 'RECEIVED' } })).toMatchObject({ kind: 'cobranca', valueCents: 1250 });
  });
});
