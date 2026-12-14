// Fechamento mensal. Função pura e auditável: devolve o total e a memória de cálculo.

export type BillingMode = 'avulso' | 'assinatura' | 'pacote';

export type PriceRule = {
  billingMode: BillingMode;
  amountCents: number;
  sessionsIncluded: number | null;
  extraSessionCents: number | null;
  chargeNoShow: boolean;
  validFrom: string; // AAAA-MM-DD
  validTo: string | null;
};

export type SessionForBilling = {
  id: string;
  dateKey: string; // data da sessão no fuso do consultório
  status: 'proposta' | 'agendada' | 'confirmada' | 'realizada' | 'falta' | 'cancelada';
};

export type InvoiceLine = { label: string; quantity: number; unitCents: number; totalCents: number };

export type InvoicePreview = {
  competence: string;
  billingMode: BillingMode | null;
  lines: InvoiceLine[];
  info?: string[]; // avisos sem valor (ex.: saldo do pacote)
  totalCents: number;
  counts: { realizadas: number; faltas: number; canceladas: number; pendentes: number };
  pendencies: string[]; // o que impede fechar com segurança
};

/** Regra de preço válida numa data. */
export function priceAt(prices: PriceRule[], dateKey: string): PriceRule | null {
  return (
    prices
      .filter((p) => p.validFrom <= dateKey && (p.validTo === null || p.validTo >= dateKey))
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null
  );
}

export function computeInvoice(
  competence: string,
  sessions: SessionForBilling[],
  prices: PriceRule[],
  todayKey: string,
  /** Sessões anteriores ao mês. Só o pacote precisa delas (saldo acumulado). */
  history: SessionForBilling[] = [],
): InvoicePreview {
  const month = sessions.filter((s) => s.dateKey.slice(0, 7) === competence.slice(0, 7));
  const realizadas = month.filter((s) => s.status === 'realizada');
  const faltas = month.filter((s) => s.status === 'falta');
  const canceladas = month.filter((s) => s.status === 'cancelada');
  const pendentes = month.filter((s) => (s.status === 'agendada' || s.status === 'confirmada') && s.dateKey < todayKey);

  const lines: InvoiceLine[] = [];
  const pendencies: string[] = [];
  if (pendentes.length > 0) {
    pendencies.push(
      `${pendentes.length} sessão(ões) já passaram e não foram marcadas como realizada ou falta.`,
    );
  }

  const monthRule = priceAt(prices, competence) ?? priceAt(prices, month[0]?.dateKey ?? competence);
  if (!monthRule) {
    pendencies.push('Não há valor cadastrado para este mês.');
    return {
      competence,
      billingMode: null,
      lines,
      totalCents: 0,
      counts: { realizadas: realizadas.length, faltas: faltas.length, canceladas: canceladas.length, pendentes: pendentes.length },
      pendencies,
    };
  }

  const info: string[] = [];
  if (monthRule.billingMode === 'pacote') {
    const size = monthRule.sessionsIncluded ?? 0;
    if (size <= 0) {
      pendencies.push('O pacote está sem a quantidade de sessões cadastrada.');
    } else {
      const billable = (s: SessionForBilling) =>
        s.dateKey >= monthRule.validFrom && (s.status === 'realizada' || (monthRule.chargeNoShow && s.status === 'falta'));
      const usedBefore = history.filter((s) => s.dateKey < competence && billable(s)).length;
      const usedNow = month.filter(billable).length;
      const pkg = packageCharge(size, usedBefore, usedNow, monthRule.validFrom < competence);
      if (pkg.toCharge > 0) {
        lines.push({ label: `Pacote de ${size} sessões`, quantity: pkg.toCharge, unitCents: monthRule.amountCents, totalCents: pkg.toCharge * monthRule.amountCents });
      }
      info.push(`Pacote: ${usedNow} sessão(ões) usada(s) neste mês, saldo de ${pkg.balance} para os próximos.`);
    }
  } else if (monthRule.billingMode === 'assinatura') {
    lines.push({ label: 'Assinatura mensal', quantity: 1, unitCents: monthRule.amountCents, totalCents: monthRule.amountCents });
    const included = monthRule.sessionsIncluded ?? 0;
    const used = realizadas.length + (monthRule.chargeNoShow ? faltas.length : 0);
    const extras = Math.max(0, used - included);
    if (extras > 0) {
      if (monthRule.extraSessionCents === null) {
        pendencies.push(`${extras} sessão(ões) além do plano, mas o valor da sessão excedente não está cadastrado.`);
      } else {
        lines.push({
          label: 'Sessões excedentes',
          quantity: extras,
          unitCents: monthRule.extraSessionCents,
          totalCents: extras * monthRule.extraSessionCents,
        });
      }
    }
  } else {
    // Avulso: cada sessão pelo valor vigente na data dela
    const groups = new Map<number, number>();
    const billable = [...realizadas, ...(monthRule.chargeNoShow ? faltas : [])];
    for (const s of billable) {
      const rule = priceAt(prices, s.dateKey);
      if (!rule || rule.billingMode !== 'avulso') {
        pendencies.push(`Sessão de ${s.dateKey} sem valor avulso vigente.`);
        continue;
      }
      groups.set(rule.amountCents, (groups.get(rule.amountCents) ?? 0) + 1);
    }
    for (const [unit, quantity] of groups) {
      lines.push({ label: 'Sessões realizadas', quantity, unitCents: unit, totalCents: unit * quantity });
    }
    if (faltas.length > 0 && !monthRule.chargeNoShow) {
      lines.push({ label: 'Faltas (não cobradas pelo contrato)', quantity: faltas.length, unitCents: 0, totalCents: 0 });
    }
  }

  return {
    competence,
    billingMode: monthRule.billingMode,
    lines,
    ...(info.length ? { info } : {}),
    totalCents: lines.reduce((sum, l) => sum + l.totalCents, 0),
    counts: { realizadas: realizadas.length, faltas: faltas.length, canceladas: canceladas.length, pendentes: pendentes.length },
    pendencies,
  };
}

/**
 * Pacote pré-pago de N sessões. O primeiro pacote é cobrado no mês em que começa;
 * um novo pacote é cobrado no mês em que o uso passa do saldo.
 */
export function packageCharge(size: number, usedBefore: number, usedNow: number, startedBefore: boolean) {
  const needed = (used: number) => Math.max(1, Math.ceil(used / size));
  const before = startedBefore ? needed(usedBefore) : 0;
  const through = needed(usedBefore + usedNow);
  return { toCharge: through - before, balance: through * size - (usedBefore + usedNow) };
}

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** "R$ 1.234,56" ou "1234,56" → centavos. */
export function parseMoneyToCents(input: string): number | null {
  const clean = input.replace(/[^\d,.-]/g, '').trim();
  if (!clean) return null;
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : null;
}

export type InvoiceForSummary = { status: string; total_cents: number; billing_mode?: string | null; breakdown?: { billingMode?: string | null } | null };

export type FinanceBucket = { faturado: number; recebido: number; pendente: number; vencido: number; quantidade: number };

/** Painel do mês: faturado, recebido, pendente e inadimplência, no total e por forma de cobrança. */
export function summarizeInvoices(invoices: InvoiceForSummary[]) {
  const empty = (): FinanceBucket => ({ faturado: 0, recebido: 0, pendente: 0, vencido: 0, quantidade: 0 });
  const total = empty();
  const byMode = new Map<string, FinanceBucket>();
  for (const inv of invoices) {
    if (inv.status === 'cancelada') continue;
    const mode = inv.billing_mode ?? inv.breakdown?.billingMode ?? 'avulso';
    if (!byMode.has(mode)) byMode.set(mode, empty());
    for (const b of [total, byMode.get(mode)!]) {
      b.quantidade += 1;
      b.faturado += inv.total_cents;
      if (inv.status === 'paga') b.recebido += inv.total_cents;
      else if (inv.status === 'vencida') b.vencido += inv.total_cents;
      else b.pendente += inv.total_cents;
    }
  }
  const delinquencyRate = total.faturado > 0 ? total.vencido / total.faturado : 0;
  return { total, byMode, delinquencyRate };
}
