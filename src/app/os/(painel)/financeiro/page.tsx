import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { actionApproveInvoice, actionInvoiceStatus } from '@/app/os/actions';
import { Button, Empty, Flash, inputClass, PageTitle, SetupNotice, Stat } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { formatCents, type InvoicePreview } from '@/lib/os/finance';
import { financeMonth, getSettingsSafe } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Financeiro' };

const INVOICE_STATUS: Record<string, { label: string; className: string }> = {
  aprovada: { label: 'Aprovada', className: 'border-sky-400/50 text-sky-100' },
  enviada: { label: 'Enviada', className: 'border-amber-400/50 text-amber-100' },
  paga: { label: 'Paga', className: 'border-emerald-400/50 text-emerald-100' },
};

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ mes?: string; ok?: string; erro?: string }> }) {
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
  const approved = rows.filter((r) => r.invoice).reduce((s, r) => s + (r.invoice!.total_cents as number), 0);
  const paid = rows.filter((r) => r.invoice?.status === 'paga').reduce((s, r) => s + (r.invoice!.total_cents as number), 0);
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

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Previsto" value={formatCents(expected)} hint="pelas sessões do mês" />
        <Stat label="Aprovado" value={formatCents(approved)} />
        <Stat label="Recebido" value={formatCents(paid)} tone="gold" />
        <Stat label="Com pendência" value={withPendencies} tone={withPendencies ? 'alert' : 'default'} hint="resolver antes de cobrar" />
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
                    {preview.billingMode ? ` · ${preview.billingMode === 'assinatura' ? 'assinatura' : 'por sessão'}` : ''}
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
                    {invoice.status === 'aprovada' ? (
                      <form action={actionInvoiceStatus} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={invoice.id} />
                        <input type="hidden" name="competence" value={competence} />
                        <input name="payment_link" placeholder="Link de pagamento (opcional)" className={`${inputClass} w-60 py-1.5 text-xs`} />
                        <Button name="status" value="enviada" variant="secondary" className="text-xs">
                          Marcar enviada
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
                        Cancelar para corrigir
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
