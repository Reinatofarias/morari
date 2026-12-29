// Tela do Financeiro (só apresentação). Os dados vêm de app/os/(painel)/financeiro/page.tsx.
import Link from 'next/link';
import { AlertTriangle, ChevronLeft, ChevronRight, ExternalLink, RefreshCw } from 'lucide-react';
import { actionApproveInvoice, actionEmitInvoice, actionInvoiceStatus, actionRefreshInvoice } from '@/app/os/actions';
import type { AsaasState } from '@/lib/os/asaas';
import { osHref } from '@/lib/os/config';
import { formatCents, summarizeInvoices, type InvoicePreview } from '@/lib/os/finance';
import { Button, ButtonLink, Card, Empty, Flash, inputClass, labelClass, PageTitle, Stat } from './ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FinanceRow = { patient: any; preview: InvoicePreview; invoice: any | null };
export type AsaasEventRow = { id: number; event: string; kind: string; summary: string; alert: boolean; received_at: string };

const KIND_LABEL: Record<string, string> = {
  cobranca: 'Cobrança',
  nota_fiscal: 'Nota fiscal',
  transferencia: 'Transferência',
  conta: 'Pague contas',
  antecipacao: 'Antecipação',
  outro: 'Outro',
};

const NF_STATUS: Record<string, string> = {
  SCHEDULED: 'agendada',
  SYNCHRONIZED: 'enviada à prefeitura',
  AUTHORIZED: 'emitida',
  PROCESSING_CANCELLATION: 'cancelando',
  CANCELED: 'cancelada',
  CANCELLATION_DENIED: 'cancelamento negado',
  ERROR: 'com erro',
};

const INVOICE_STATUS: Record<string, { label: string; className: string }> = {
  previa: { label: 'Prévia', className: 'border-surface-soft bg-surface-soft/50 text-muted-light' },
  aprovada: { label: 'Aprovada', className: 'border-sky-400/40 bg-sky-400/10 text-sky-200' },
  enviada: { label: 'Enviada', className: 'border-amber-400/40 bg-amber-400/10 text-amber-200' },
  paga: { label: 'Paga', className: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200' },
  vencida: { label: 'Vencida', className: 'border-rose-400/40 bg-rose-400/10 text-rose-200' },
};

const MODE_LABEL: Record<string, string> = { avulso: 'Por sessão', assinatura: 'Assinatura', pacote: 'Pacote' };

const ASAAS_STATUS: Record<string, string> = {
  PENDING: 'aguardando pagamento',
  RECEIVED: 'recebida',
  CONFIRMED: 'confirmada',
  RECEIVED_IN_CASH: 'recebida em dinheiro',
  OVERDUE: 'vencida',
  REFUNDED: 'estornada',
  DELETED: 'removida',
};

const dmy = (d: string) => String(d).split('-').reverse().join('/');

export function FinanceView({
  base,
  competence,
  monthName,
  prev,
  next,
  todayKey,
  rows,
  events,
  timezone,
  asaas,
  sp,
}: {
  base: '' | '/os';
  competence: string;
  monthName: string;
  prev: string;
  next: string;
  todayKey: string;
  rows: FinanceRow[];
  events: AsaasEventRow[];
  timezone: string;
  asaas: AsaasState;
  sp: { ok?: string; erro?: string; emitir?: string };
}) {
  const expected = rows.reduce((s, r) => s + r.preview.totalCents, 0);
  const summary = summarizeInvoices(rows.flatMap((r) => (r.invoice ? [r.invoice] : [])));
  const withPendencies = rows.filter((r) => !r.invoice && r.preview.pendencies.length > 0).length;
  const toApprove = rows.filter((r) => !r.invoice && r.preview.totalCents > 0).length;
  const visible = rows.filter((r) => r.invoice || r.preview.totalCents > 0 || r.preview.pendencies.length > 0 || r.preview.counts.realizadas > 0);
  const receivedPct = summary.total.faturado > 0 ? Math.round((summary.total.recebido / summary.total.faturado) * 100) : 0;
  const defaultDue = addDays(todayKey, 5);

  return (
    <>
      <PageTitle
        title="Financeiro"
        description={`Fechamento de ${monthName}`}
        actions={
          <>
            <AsaasChip asaas={asaas} />
            <nav aria-label="Mês" className="flex items-center gap-1">
              <Link href={osHref(base, `/financeiro?mes=${prev}`)} aria-label="Mês anterior" className="rounded-lg border border-surface-soft bg-surface p-2 text-ice os-shadow hover:bg-surface-soft/50">
                <ChevronLeft className="h-4 w-4" />
              </Link>
              <Link href={osHref(base, '/financeiro')} className="rounded-lg border border-surface-soft bg-surface px-3 py-1.5 text-sm text-ice os-shadow hover:bg-surface-soft/50">
                Este mês
              </Link>
              <Link href={osHref(base, `/financeiro?mes=${next}`)} aria-label="Próximo mês" className="rounded-lg border border-surface-soft bg-surface p-2 text-ice os-shadow hover:bg-surface-soft/50">
                <ChevronRight className="h-4 w-4" />
              </Link>
            </nav>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      {/* Indicadores do mês */}
      <section aria-label="Resumo do mês" className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Faturado" value={formatCents(summary.total.faturado)} hint={`${summary.total.quantidade} cobrança(s) aprovada(s)`} />
        <Stat label="Recebido" value={formatCents(summary.total.recebido)} hint={`${receivedPct}% do faturado`} tone="gold" />
        <Stat label="A receber" value={formatCents(summary.total.pendente)} hint="aprovadas e enviadas" />
        <Stat
          label="Inadimplência"
          value={formatCents(summary.total.vencido)}
          hint={`${Math.round(summary.delinquencyRate * 100)}% do faturado`}
          tone={summary.total.vencido ? 'alert' : 'default'}
        />
      </section>

      <div data-guide="fechamento" className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-surface-soft bg-surface px-5 py-3 text-sm os-shadow">
        <span className="text-muted-light">
          Previsto pelas sessões: <strong className="font-medium text-ice tabular-nums">{formatCents(expected)}</strong>
        </span>
        <span className="text-muted-light">
          Para aprovar: <strong className="font-medium text-ice">{toApprove}</strong>
        </span>
        {withPendencies ? (
          <span className="inline-flex items-center gap-1.5 text-rose-200">
            <AlertTriangle aria-hidden className="h-4 w-4" /> {withPendencies} com pendência para resolver antes de cobrar
          </span>
        ) : null}
        <div className="ml-auto hidden min-w-40 flex-1 items-center gap-2 sm:flex sm:max-w-64" title="Recebido sobre faturado">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-soft">
            <div className="h-full rounded-full bg-gold" style={{ width: `${receivedPct}%` }} />
          </div>
          <span className="text-xs tabular-nums text-muted-light">{receivedPct}%</span>
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Cobranças por paciente */}
        <section aria-label="Cobranças por paciente" className="min-w-0 space-y-3">
          <h2 className="text-sm font-semibold tracking-tight text-ice">Cobranças por paciente</h2>
          {visible.length === 0 ? (
            <Empty>Nenhuma sessão ou valor neste mês.</Empty>
          ) : (
            visible.map((row) => (
              <InvoiceCard key={row.patient.id} row={row} base={base} competence={competence} todayKey={todayKey} defaultDue={defaultDue} asaas={asaas} emitting={sp.emitir === row.invoice?.id} />
            ))
          )}
          <p className="pt-1 text-xs text-muted">
            O total é recalculado no servidor na hora de aprovar. Depois de aprovada, a cobrança não muda sozinha: para corrigir, cancele e aprove de novo.
          </p>
        </section>

        {/* Lateral: por forma de cobrança e Asaas */}
        <aside className="space-y-6">
          <Card title="Por forma de cobrança">
            {summary.byMode.size === 0 ? (
              <p className="text-sm text-muted-light">Aparece quando houver cobranças aprovadas.</p>
            ) : (
              <ul className="divide-y divide-surface-soft">
                {[...summary.byMode.entries()].map(([mode, b]) => (
                  <li key={mode} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm text-ice">
                        {MODE_LABEL[mode] ?? mode} <span className="text-xs text-muted">· {b.quantidade}</span>
                      </span>
                      <span className="font-mono text-sm tabular-nums text-ice">{formatCents(b.faturado)}</span>
                    </div>
                    <p className="mt-0.5 text-xs tabular-nums text-muted-light">
                      recebido {formatCents(b.recebido)} · a receber {formatCents(b.pendente)}
                      {b.vencido ? <span className="text-rose-200"> · vencido {formatCents(b.vencido)}</span> : null}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Asaas">
            <AsaasDetails asaas={asaas} />
          </Card>

          <Card title="Movimentações do Asaas">
            {events.length === 0 ? (
              <p className="text-sm text-muted-light">Os avisos do Asaas aparecem aqui: pagamentos, notas fiscais, transferências, contas e antecipações.</p>
            ) : (
              <ul className="space-y-3">
                {events.map((e) => (
                  <li key={e.id} className="flex gap-3">
                    <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.alert ? 'bg-rose-400' : 'bg-surface-soft'}`} />
                    <div className="min-w-0">
                      <p className={`text-sm ${e.alert ? 'text-rose-200' : 'text-ice'}`}>{e.summary}</p>
                      <p className="text-xs text-muted">
                        {KIND_LABEL[e.kind] ?? e.kind} · {fmtWhen(e.received_at, timezone)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}

function AsaasChip({ asaas }: { asaas: AsaasState }) {
  const [label, cls] = !asaas.ok
    ? ['Asaas desligado', 'border-surface-soft bg-surface text-muted-light']
    : asaas.config.environment === 'sandbox'
      ? ['Asaas · sandbox', 'border-amber-400/40 bg-amber-400/10 text-amber-200']
      : ['Asaas · produção', 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'];
  return (
    <span className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium ${cls}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

function AsaasDetails({ asaas }: { asaas: AsaasState }) {
  return (
    <div className="space-y-3 text-sm">
      {asaas.ok ? (
        <p className="text-ice">
          {asaas.config.environment === 'sandbox' ? (
            <>
              Conectado ao <strong className="font-medium text-amber-200">sandbox</strong>: cobranças de teste, sem dinheiro real.
            </>
          ) : (
            <>
              Conectado em <strong className="font-medium text-emerald-200">produção</strong>: cobranças reais.
            </>
          )}
        </p>
      ) : (
        <p className="text-muted-light">Emissão desligada. {asaas.reason}</p>
      )}
      <ol className="space-y-1.5 text-xs text-muted-light">
        <li>1. Aprove a cobrança do mês.</li>
        <li>2. Clique em “Emitir no Asaas”, confira a prévia e confirme.</li>
        <li>3. Pagamento, vencimento e estorno atualizam sozinhos.</li>
      </ol>
      <p className="text-xs text-muted">Nada é emitido sem a sua confirmação.</p>
    </div>
  );
}

function InvoiceCard({
  row,
  base,
  competence,
  todayKey,
  defaultDue,
  asaas,
  emitting,
}: {
  row: FinanceRow;
  base: '' | '/os';
  competence: string;
  todayKey: string;
  defaultDue: string;
  asaas: AsaasState;
  emitting: boolean;
}) {
  const { patient, preview, invoice } = row;
  const shown: InvoicePreview = invoice ? (invoice.breakdown as InvoicePreview) : preview;
  const status = INVOICE_STATUS[invoice?.status ?? 'previa'] ?? INVOICE_STATUS.previa;
  const meta = [
    `${preview.counts.realizadas} realizada(s)`,
    preview.counts.faltas ? `${preview.counts.faltas} falta(s)` : null,
    preview.counts.canceladas ? `${preview.counts.canceladas} cancelada(s)` : null,
    preview.counts.pendentes ? `${preview.counts.pendentes} sem marcar` : null,
    preview.billingMode ? MODE_LABEL[preview.billingMode]?.toLowerCase() : null,
  ].filter(Boolean);
  const hidden = (
    <>
      <input type="hidden" name="id" value={invoice?.id ?? ''} />
      <input type="hidden" name="competence" value={competence} />
    </>
  );

  return (
    <article className="rounded-xl border border-surface-soft bg-surface os-shadow">
      {/* Cabeçalho: quem, situação e valor */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <Link href={osHref(base, `/pacientes/${patient.id}`)} className="font-medium text-ice hover:text-gold">
            {patient.name}
          </Link>
          <p className="mt-0.5 text-xs text-muted-light">{meta.join(' · ')}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${status.className}`}>
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
            {status.label}
          </span>
          <span className="font-mono text-lg font-medium tabular-nums text-ice">{formatCents(invoice ? (invoice.total_cents as number) : preview.totalCents)}</span>
        </div>
      </div>

      {/* Memória de cálculo */}
      <div className="px-5 pb-4">
        <Lines preview={shown} />
        {shown?.info?.map((t) => (
          <p key={t} className="mt-2 text-xs text-muted-light">
            {t}
          </p>
        ))}
        {!invoice && preview.pendencies.length > 0 ? (
          <ul className="mt-3 space-y-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {preview.pendencies.map((p) => (
              <li key={p}>• {p}</li>
            ))}
          </ul>
        ) : null}
        {invoice?.asaas_payment_id ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-surface-soft/40 px-3 py-2 text-xs text-muted-light">
            <span>
              <span className="font-medium text-ice">Asaas{invoice.asaas_environment === 'sandbox' ? ' (sandbox)' : ''}</span>:{' '}
              {ASAAS_STATUS[invoice.asaas_status] ?? invoice.asaas_status ?? '—'}
            </span>
            {invoice.due_date ? <span>vence {dmy(invoice.due_date)}</span> : null}
            {invoice.payment_link ? (
              <a href={invoice.payment_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold hover:underline">
                Abrir fatura <ExternalLink aria-hidden className="h-3 w-3" />
              </a>
            ) : null}
            {invoice.nf_status ? (
              <span className="inline-flex items-center gap-x-3 sm:border-l sm:border-surface-soft sm:pl-4">
                <span>
                  <span className="font-medium text-ice">Nota fiscal</span>
                  {invoice.nf_number ? ` nº ${invoice.nf_number}` : ''}: {NF_STATUS[invoice.nf_status] ?? invoice.nf_status}
                </span>
                {invoice.nf_pdf_url ? (
                  <a href={invoice.nf_pdf_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold hover:underline">
                    PDF <ExternalLink aria-hidden className="h-3 w-3" />
                  </a>
                ) : null}
              </span>
            ) : null}
          </div>
        ) : null}
        {invoice?.asaas_error ? (
          <p className="mt-3 rounded-lg border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">Última tentativa no Asaas falhou: {invoice.asaas_error}</p>
        ) : null}
      </div>

      {/* Prévia da emissão */}
      {invoice && invoice.status === 'aprovada' && !invoice.asaas_payment_id && emitting ? (
        <form action={actionEmitInvoice} className="mx-5 mb-4 space-y-4 rounded-lg border border-gold/40 bg-gold/5 p-4">
          {hidden}
          <p className="text-sm font-semibold text-ice">Conferir antes de emitir no Asaas</p>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted-light">Paciente</dt>
            <dd className="text-ice">{patient.name}</dd>
            <dt className="text-muted-light">CPF/CNPJ</dt>
            <dd className={patient.cpf_cnpj ? 'text-ice' : 'text-rose-200'}>
              {patient.cpf_cnpj ? (
                maskDoc(patient.cpf_cnpj)
              ) : (
                <Link href={osHref(base, `/pacientes/${patient.id}`)} className="underline">
                  Cadastrar na ficha do paciente
                </Link>
              )}
            </dd>
            <dt className="text-muted-light">Valor</dt>
            <dd className="font-mono tabular-nums text-ice">{formatCents(invoice.total_cents as number)}</dd>
            <dt className="text-muted-light">Pagamento</dt>
            <dd className="text-ice">Pix, boleto ou cartão (o paciente escolhe)</dd>
            <dt className="text-muted-light">Ambiente</dt>
            <dd className={asaas.ok && asaas.config.environment === 'producao' ? 'text-emerald-200' : 'text-amber-200'}>
              {asaas.ok ? (asaas.config.environment === 'sandbox' ? 'Sandbox (teste)' : 'Produção (cobrança real)') : asaas.reason}
            </dd>
          </dl>
          <div className="flex flex-wrap items-end gap-4">
            <label className="space-y-1">
              <span className={labelClass}>Vencimento</span>
              <input type="date" name="due_date" required min={todayKey} defaultValue={defaultDue} className={`${inputClass} w-44`} />
            </label>
            <label className="flex items-center gap-2 pb-2.5 text-sm text-muted-light">
              <input type="checkbox" name="confirm" className="accent-[var(--color-gold)]" />
              Conferi os dados
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!asaas.ok || !patient.cpf_cnpj}>Emitir cobrança</Button>
            <ButtonLink href={osHref(base, `/financeiro?mes=${competence}`)}>Voltar</ButtonLink>
          </div>
        </form>
      ) : null}

      {/* Ações */}
      <div className="flex flex-wrap items-center gap-2 border-t border-surface-soft px-5 py-3">
        {!invoice ? (
          <form action={actionApproveInvoice} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="patient_id" value={patient.id} />
            <input type="hidden" name="competence" value={competence} />
            <Button disabled={preview.totalCents === 0}>Aprovar cobrança</Button>
            {preview.pendencies.length > 0 ? (
              <label className="flex items-center gap-1.5 text-xs text-muted-light">
                <input type="checkbox" name="force" className="accent-[var(--color-gold)]" /> Aprovar mesmo assim
              </label>
            ) : null}
          </form>
        ) : (
          <>
            {invoice.status === 'aprovada' && !invoice.asaas_payment_id && !emitting ? (
              <ButtonLink href={osHref(base, `/financeiro?mes=${competence}&emitir=${invoice.id}`)} variant="primary">
                Emitir no Asaas
              </ButtonLink>
            ) : null}
            {invoice.asaas_payment_id && invoice.status !== 'paga' ? (
              <form action={actionRefreshInvoice}>
                {hidden}
                <Button variant="secondary">
                  <RefreshCw aria-hidden className="h-3.5 w-3.5" /> Atualizar
                </Button>
              </form>
            ) : null}
            {invoice.status !== 'paga' ? (
              <form action={actionInvoiceStatus}>
                {hidden}
                <Button name="status" value="paga" variant="secondary">
                  Marcar recebido
                </Button>
              </form>
            ) : null}
            {invoice.status === 'aprovada' && !invoice.asaas_payment_id ? (
              <details className="relative">
                <summary className="flex h-9 cursor-pointer list-none items-center rounded-lg px-3 text-sm text-muted-light hover:bg-surface-soft/50 hover:text-ice">
                  Cobrar fora do Asaas
                </summary>
                <form action={actionInvoiceStatus} className="absolute left-0 z-10 mt-1 flex w-80 flex-col gap-2 rounded-lg border border-surface-soft bg-surface p-3 os-shadow">
                  {hidden}
                  <input name="payment_link" placeholder="Link de pagamento (opcional)" className={inputClass} />
                  <Button name="status" value="enviada" variant="secondary">
                    Marcar como enviada
                  </Button>
                </form>
              </details>
            ) : null}
            <form action={actionInvoiceStatus} className="ml-auto">
              {hidden}
              <input type="hidden" name="reason" value="correção" />
              <Button name="status" value="cancelada" variant="ghost">
                {invoice.asaas_payment_id ? 'Cancelar (remove no Asaas)' : 'Cancelar para corrigir'}
              </Button>
            </form>
          </>
        )}
      </div>
    </article>
  );
}

function Lines({ preview }: { preview: InvoicePreview }) {
  if (!preview?.lines?.length) return null;
  return (
    <table className="mt-3 w-full text-sm">
      <tbody className="divide-y divide-surface-soft">
        {preview.lines.map((l, i) => (
          <tr key={i}>
            <td className="py-1.5 text-muted-light">
              {l.label}
              <span className="block font-mono text-xs tabular-nums text-muted sm:hidden">
                {l.quantity} × {formatCents(l.unitCents)}
              </span>
            </td>
            <td className="hidden py-1.5 text-right font-mono text-xs tabular-nums text-muted-light sm:table-cell">
              {l.quantity} × {formatCents(l.unitCents)}
            </td>
            <td className="py-1.5 text-right align-top font-mono tabular-nums text-ice sm:w-32">{formatCents(l.totalCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function maskDoc(doc: string) {
  const d = doc.replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : `**.${d.slice(2, 5)}.${d.slice(5, 8)}/****-**`;
}

function fmtWhen(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso));
}

function addDays(key: string, days: number) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
