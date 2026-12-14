import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { actionApproveInvoice, actionEmitInvoice, actionInvoiceStatus, actionRefreshInvoice } from '@/app/os/actions';
import { asaasState } from '@/lib/os/asaas';
import { Button, ButtonLink, Empty, Flash, inputClass, PageTitle, SetupNotice, Stat } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { formatCents, summarizeInvoices, type InvoicePreview } from '@/lib/os/finance';
import { financeMonth, getSettingsSafe } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Financeiro' };

const INVOICE_STATUS: Record<string, { label: string; className: string }> = {
  aprovada: { label: 'Aprovada', className: 'border-sky-400/50 text-sky-100' },
  enviada: { label: 'Enviada', className: 'border-amber-400/50 text-amber-100' },
  paga: { label: 'Paga', className: 'border-emerald-400/50 text-emerald-100' },
  vencida: { label: 'Vencida', className: 'border-rose-400/60 text-rose-100' },
};

const MODE_LABEL: Record<string, string> = { avulso: 'Por sessão', assinatura: 'Assinatura', pacote: 'Pacote' };

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ mes?: string; ok?: string; erro?: string; emitir?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  if (!settings) {
    return (
      <>
        <PageTitle title="Financeiro" />
        <SetupNotice />
      </>
    );
  }
  const todayKey = dateKeyInZone(new Date(), settings.timezone);
  const competence = /^\d{4}-\d{2}-01$/.test(sp.mes ?? '') ? sp.mes! : `${todayKey.slice(0, 7)}-01`;
  const prev = `${addDaysToKey(competence, -1).slice(0, 7)}-01`;
  const next = `${addDaysToKey(competence, 32).slice(0, 7)}-01`;
  const rows = await financeMonth(competence, settings);
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${competence}T12:00:00Z`));

  const expected = rows.reduce((s, r) => s + r.preview.totalCents, 0);
  const summary = summarizeInvoices(rows.flatMap((r) => (r.invoice ? [r.invoice] : [])));
  const asaas = asaasState();
  const defaultDue = addDaysToKey(todayKey, 5);
  const withPendencies = rows.filter((r) => !r.invoice && r.preview.pendencies.length > 0).length;
  const visible = rows.filter((r) => r.invoice || r.preview.totalCents > 0 || r.preview.pendencies.length > 0 || r.preview.counts.realizadas > 0);

  return (
    <>
      <PageTitle
        title="Financeiro"
        description={`Fechamento de ${monthName}`}
        actions={
          <>
            <Link href={osHref(base, `/financeiro?mes=${prev}`)} aria-label="Mês anterior" className="rounded-lg border border-surface-soft p-2 text-ice hover:border-gold/60">
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <Link href={osHref(base, '/financeiro')} className="rounded-lg border border-surface-soft px-3 py-2 text-sm text-ice hover:border-gold/60">
              Este mês
            </Link>
            <Link href={osHref(base, `/financeiro?mes=${next}`)} aria-label="Próximo mês" className="rounded-lg border border-surface-soft p-2 text-ice hover:border-gold/60">
              <ChevronRight className="h-4 w-4" />
            </Link>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Previsto" value={formatCents(expected)} hint="pelas sessões do mês" />
        <Stat label="Faturado" value={formatCents(summary.total.faturado)} hint={`${summary.total.quantidade} cobrança(s)`} />
        <Stat label="Recebido" value={formatCents(summary.total.recebido)} tone="gold" />
        <Stat label="A receber" value={formatCents(summary.total.pendente)} hint="aprovadas e enviadas" />
        <Stat
          label="Inadimplência"
          value={formatCents(summary.total.vencido)}
          hint={`${Math.round(summary.delinquencyRate * 100)}% do faturado`}
          tone={summary.total.vencido ? 'alert' : 'default'}
        />
        <Stat label="Com pendência" value={withPendencies} tone={withPendencies ? 'alert' : 'default'} hint="resolver antes de cobrar" />
      </div>

      <div className="mb-6 grid gap-3 lg:grid-cols-[2fr_1fr]">
        {summary.byMode.size > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-surface-soft bg-surface p-4">
            <p className="mb-2 text-xs uppercase tracking-wider text-muted">Por forma de cobrança</p>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1 font-normal">Forma</th>
                  <th className="py-1 text-right font-normal">Faturado</th>
                  <th className="py-1 text-right font-normal">Recebido</th>
                  <th className="py-1 text-right font-normal">A receber</th>
                  <th className="py-1 text-right font-normal">Vencido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-soft/60 tabular-nums">
                {[...summary.byMode.entries()].map(([mode, b]) => (
                  <tr key={mode}>
                    <td className="py-1.5 text-ice">
                      {MODE_LABEL[mode] ?? mode} <span className="text-xs text-muted">({b.quantidade})</span>
                    </td>
                    <td className="py-1.5 text-right text-ice">{formatCents(b.faturado)}</td>
                    <td className="py-1.5 text-right text-muted-light">{formatCents(b.recebido)}</td>
                    <td className="py-1.5 text-right text-muted-light">{formatCents(b.pendente)}</td>
                    <td className={`py-1.5 text-right ${b.vencido ? 'text-rose-200' : 'text-muted-light'}`}>{formatCents(b.vencido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div />
        )}
        <div className="rounded-xl border border-surface-soft bg-surface p-4 text-sm">
          <p className="mb-2 text-xs uppercase tracking-wider text-muted">Asaas</p>
          {asaas.ok ? (
            <p className="text-ice">
              Conectado ·{' '}
              <span className={asaas.config.environment === 'sandbox' ? 'text-amber-200' : 'text-emerald-200'}>
                {asaas.config.environment === 'sandbox' ? 'SANDBOX (testes, sem dinheiro real)' : 'PRODUÇÃO (cobranças reais)'}
              </span>
            </p>
          ) : (
            <p className="text-muted-light">Emissão desligada. {asaas.reason}</p>
          )}
          <p className="mt-2 text-xs text-muted">Nada é emitido sozinho: aprove, confira a prévia e confirme a emissão de cada cobrança.</p>
        </div>
      </div>

      {visible.length === 0 ? (
        <Empty>Nenhuma sessão ou valor neste mês.</Empty>
      ) : (
        <div className="space-y-3">
          {visible.map(({ patient, preview, invoice }) => (
            <article key={patient.id} className="rounded-xl border border-surface-soft bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={osHref(base, `/pacientes/${patient.id}`)} className="font-medium text-ice hover:text-gold">
                    {patient.name}
                  </Link>
                  <p className="text-xs text-muted-light">
                    {preview.counts.realizadas} realizada(s)
                    {preview.counts.faltas ? ` · ${preview.counts.faltas} falta(s)` : ''}
                    {preview.counts.canceladas ? ` · ${preview.counts.canceladas} cancelada(s)` : ''}
                    {preview.counts.pendentes ? ` · ${preview.counts.pendentes} ainda por acontecer` : ''}
                    {preview.billingMode ? ` · ${MODE_LABEL[preview.billingMode]?.toLowerCase() ?? preview.billingMode}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold tabular-nums text-ice">{formatCents(invoice ? (invoice.total_cents as number) : preview.totalCents)}</p>
                  {invoice ? (
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] uppercase tracking-wider ${INVOICE_STATUS[invoice.status]?.className ?? ''}`}>
                      {INVOICE_STATUS[invoice.status]?.label ?? invoice.status}
                    </span>
                  ) : (
                    <span className="text-[11px] uppercase tracking-wider text-muted">Prévia</span>
                  )}
                </div>
              </div>

              <Lines preview={invoice ? (invoice.breakdown as InvoicePreview) : preview} />
              {(invoice ? (invoice.breakdown as InvoicePreview)?.info : preview.info)?.map((t) => (
                <p key={t} className="mt-2 text-xs text-muted-light">
                  {t}
                </p>
              ))}

              {invoice?.asaas_payment_id ? (
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-light">
                  <span>
                    Asaas {invoice.asaas_environment === 'sandbox' ? '(sandbox)' : ''}: {invoice.asaas_status ?? '—'}
                    {invoice.due_date ? ` · vence ${String(invoice.due_date).split('-').reverse().join('/')}` : ''}
                  </span>
                  {invoice.payment_link ? (
                    <a href={invoice.payment_link} target="_blank" rel="noreferrer" className="text-gold hover:underline">
                      Abrir fatura
                    </a>
                  ) : null}
                </p>
              ) : null}
              {invoice?.asaas_error ? (
                <p className="mt-2 rounded-lg border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs text-rose-100">Última tentativa no Asaas falhou: {invoice.asaas_error}</p>
              ) : null}

              {invoice && invoice.status === 'aprovada' && !invoice.asaas_payment_id && sp.emitir === invoice.id ? (
                <form action={actionEmitInvoice} className="mt-3 space-y-3 rounded-lg border border-gold/40 bg-gold/5 p-3 text-sm">
                  <input type="hidden" name="id" value={invoice.id} />
                  <input type="hidden" name="competence" value={competence} />
                  <p className="font-medium text-ice">Prévia da emissão no Asaas</p>
                  <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
                    <dt className="text-muted">Paciente</dt>
                    <dd className="text-ice">{patient.name}</dd>
                    <dt className="text-muted">CPF/CNPJ</dt>
                    <dd className={patient.cpf_cnpj ? 'text-ice' : 'text-rose-200'}>{patient.cpf_cnpj ? maskDoc(patient.cpf_cnpj) : 'Falta cadastrar na ficha do paciente'}</dd>
                    <dt className="text-muted">Valor</dt>
                    <dd className="text-ice">{formatCents(invoice.total_cents as number)}</dd>
                    <dt className="text-muted">Pagamento</dt>
                    <dd className="text-ice">Pix, boleto ou cartão (o paciente escolhe na fatura)</dd>
                    <dt className="text-muted">Ambiente</dt>
                    <dd className={asaas.ok && asaas.config.environment === 'producao' ? 'text-emerald-200' : 'text-amber-200'}>
                      {asaas.ok ? (asaas.config.environment === 'sandbox' ? 'Sandbox (teste)' : 'Produção (cobrança real)') : asaas.reason}
                    </dd>
                  </dl>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-light">Vencimento</span>
                    <input type="date" name="due_date" required min={todayKey} defaultValue={defaultDue} className={`${inputClass} w-44 py-1.5 text-xs`} />
                  </label>
                  <label className="flex items-start gap-2 text-xs text-muted-light">
                    <input type="checkbox" name="confirm" className="mt-0.5 accent-[var(--color-gold)]" />
                    Conferi os dados. Emitir esta cobrança no Asaas.
                  </label>
                  <div className="flex gap-2">
                    <Button className="text-xs" disabled={!asaas.ok || !patient.cpf_cnpj}>
                      Emitir cobrança
                    </Button>
                    <Link href={osHref(base, `/financeiro?mes=${competence}`)} className="rounded-lg px-3 py-1.5 text-xs text-muted-light hover:text-ice">
                      Voltar
                    </Link>
                  </div>
                </form>
              ) : null}

              {!invoice && preview.pendencies.length > 0 ? (
                <ul className="mt-3 space-y-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                  {preview.pendencies.map((p) => (
                    <li key={p}>• {p}</li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-surface-soft pt-3">
                {!invoice ? (
                  <form action={actionApproveInvoice} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="patient_id" value={patient.id} />
                    <input type="hidden" name="competence" value={competence} />
                    {preview.pendencies.length > 0 ? (
                      <label className="flex items-center gap-1.5 text-xs text-muted-light">
                        <input type="checkbox" name="force" className="accent-[var(--color-gold)]" /> Aprovar mesmo assim
                      </label>
                    ) : null}
                    <Button className="text-xs" disabled={preview.totalCents === 0}>
                      Aprovar cobrança
                    </Button>
                  </form>
                ) : (
                  <>
                    {invoice.status === 'aprovada' && !invoice.asaas_payment_id && sp.emitir !== invoice.id ? (
                      <ButtonLink href={osHref(base, `/financeiro?mes=${competence}&emitir=${invoice.id}`)} variant="primary">
                        Emitir no Asaas…
                      </ButtonLink>
                    ) : null}
                    {invoice.asaas_payment_id && invoice.status !== 'cancelada' ? (
                      <form action={actionRefreshInvoice}>
                        <input type="hidden" name="id" value={invoice.id} />
                        <input type="hidden" name="competence" value={competence} />
                        <Button variant="secondary" className="text-xs">
                          Atualizar pelo Asaas
                        </Button>
                      </form>
                    ) : null}
                    {invoice.status === 'aprovada' && !invoice.asaas_payment_id ? (
                      <form action={actionInvoiceStatus} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={invoice.id} />
                        <input type="hidden" name="competence" value={competence} />
                        <input name="payment_link" placeholder="Link de pagamento (opcional)" className={`${inputClass} w-60 py-1.5 text-xs`} />
                        <Button name="status" value="enviada" variant="secondary" className="text-xs">
                          Marcar enviada (fora do Asaas)
                        </Button>
                      </form>
                    ) : null}
                    {invoice.status !== 'paga' ? (
                      <form action={actionInvoiceStatus}>
                        <input type="hidden" name="id" value={invoice.id} />
                        <input type="hidden" name="competence" value={competence} />
                        <Button name="status" value="paga" className="text-xs">
                          Recebido
                        </Button>
                      </form>
                    ) : null}
                    <form action={actionInvoiceStatus} className="ml-auto">
                      <input type="hidden" name="id" value={invoice.id} />
                      <input type="hidden" name="competence" value={competence} />
                      <input type="hidden" name="reason" value="correção" />
                      <Button name="status" value="cancelada" variant="ghost" className="text-xs">
                        {invoice.asaas_payment_id ? 'Cancelar (remove no Asaas)' : 'Cancelar para corrigir'}
                      </Button>
                    </form>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-muted">
        O total é sempre recalculado no servidor na hora de aprovar. Depois de aprovada, a cobrança não muda sozinha: para corrigir, cancele e aprove de novo.
      </p>
    </>
  );
}

function maskDoc(doc: string) {
  const d = doc.replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : `**.${d.slice(2, 5)}.${d.slice(5, 8)}/****-**`;
}

function Lines({ preview }: { preview: InvoicePreview }) {
  if (!preview?.lines?.length) return null;
  return (
    <table className="mt-3 w-full text-sm">
      <tbody className="divide-y divide-surface-soft/60">
        {preview.lines.map((l, i) => (
          <tr key={i}>
            <td className="py-1.5 text-muted-light">{l.label}</td>
            <td className="py-1.5 text-right tabular-nums text-muted-light">
              {l.quantity} × {formatCents(l.unitCents)}
            </td>
            <td className="py-1.5 text-right tabular-nums text-ice">{formatCents(l.totalCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
