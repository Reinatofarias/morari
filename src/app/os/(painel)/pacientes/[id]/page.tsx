import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { actionAddPrice, actionProposeMonth, actionSavePlan, actionUpdatePatient } from '@/app/os/actions';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle, Stat, StatusBadge } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { formatCents } from '@/lib/os/finance';
import { phoneLabel, WEEKDAY_NAMES, whenLabel } from '@/lib/os/format';
import { getSettingsSafe, patientDetail } from '@/lib/os/queries';
import { FREQUENCY_LABEL, type Frequency } from '@/lib/os/recurrence';
import { patientStats } from '@/lib/os/patient-stats';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Paciente' };

export default async function PacientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const base = await requireOsSession();
  const { id } = await params;
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  const data = await patientDetail(id);
  if (!data || !settings) notFound();
  const { patient, plan, prices, sessions, invoices } = data;
  const tz = settings.timezone;
  const now = new Date();
  const todayKey = dateKeyInZone(now, tz);
  const thisMonth = `${todayKey.slice(0, 7)}-01`;
  const nextMonth = `${addDaysToKey(thisMonth, 32).slice(0, 7)}-01`;
  const monthName = (c: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${c}T12:00:00Z`));

  const stats = patientStats(sessions, tz, now);
  const dayLabel = (iso: string | null) => (iso ? whenLabel(iso, tz, { withWeekday: true }).split(' · ')[0] : '—');
  const hourLabel = (iso: string | null) => (iso ? whenLabel(iso, tz).split(' · ')[1] : undefined);
  const currentPrice = prices.find((p) => p.valid_from <= todayKey && (!p.valid_to || p.valid_to >= todayKey));

  // Linha do tempo agrupada por mês
  const byMonth = new Map<string, typeof sessions>();
  for (const s of sessions) {
    const k = dateKeyInZone(new Date(s.startsAt), tz).slice(0, 7);
    byMonth.set(k, [...(byMonth.get(k) ?? []), s]);
  }

  return (
    <>
      <Link href={osHref(base, '/pacientes')} className="text-sm text-muted-light hover:text-ice">
        ← Pacientes
      </Link>
      <PageTitle
        title={patient.name}
        description={`${phoneLabel(patient.whatsapp)} · ${patient.modality === 'online' ? 'Online' : 'Presencial'}${patient.started_on ? ` · desde ${patient.started_on.split('-').reverse().join('/')}` : ''}`}
        actions={
          <>
            <span className="rounded-full border border-surface-soft px-3 py-1 text-xs uppercase tracking-wider text-muted-light">{patient.status}</span>
            <Link
              href={osHref(base, `/pacientes/${patient.id}/prontuario`)}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-gold px-3.5 text-sm font-medium text-background os-shadow hover:bg-gold-soft"
            >
              Prontuário
            </Link>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Próxima sessão" value={dayLabel(stats.next)} hint={stats.next ? hourLabel(stats.next) : 'nenhuma marcada'} />
        <Stat label="Realizadas no mês" value={stats.thisMonth} hint={`${stats.lastMonth} no mês anterior`} />
        <Stat label="Realizadas no total" value={stats.total} hint={stats.first ? `desde ${dayLabel(stats.first)}` : 'nenhuma ainda'} />
        <Stat label="Valor vigente" value={currentPrice ? formatCents(currentPrice.amount_cents) : '—'} hint={currentPrice ? (currentPrice.billing_mode === 'assinatura' ? 'assinatura mensal' : currentPrice.billing_mode === 'pacote' ? `pacote de ${currentPrice.sessions_included} sessões` : 'por sessão') : 'definir valor'} tone="gold" />
      </div>
      <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-surface-soft bg-surface-soft os-shadow sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Primeiro atendimento', value: dayLabel(stats.first) },
          { label: 'Última realizada', value: dayLabel(stats.last) },
          { label: 'Pendentes de registro', value: stats.pending, alert: stats.pending > 0 },
          { label: 'Remarcadas', value: stats.rescheduled },
          { label: 'Canceladas', value: stats.cancelled },
          { label: 'Faltas', value: stats.missed, alert: stats.missed > 0 },
        ].map((i) => (
          <div key={i.label} className="bg-surface px-4 py-3">
            <dt className="text-[11px] font-medium text-muted-light">{i.label}</dt>
            <dd className={`mt-1 font-mono text-sm font-medium tabular-nums ${i.alert ? 'text-rose-300' : 'text-ice'}`}>{i.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Histórico de sessões">
            {sessions.length === 0 ? (
              <Empty>Nenhuma sessão ainda.</Empty>
            ) : (
              <div className="space-y-5">
                {[...byMonth.entries()].map(([month, list]) => {
                  const r = list.filter((s) => s.status === 'realizada').length;
                  const f = list.filter((s) => s.status === 'falta').length;
                  const c = list.filter((s) => s.status === 'cancelada' && !s.rescheduled).length;
                  const m = list.filter((s) => s.rescheduled).length;
                  return (
                    <div key={month}>
                      <div className="mb-2 flex items-baseline justify-between">
                        <h3 className="text-sm font-semibold capitalize text-ice">{monthName(`${month}-01`)}</h3>
                        <p className="text-xs text-muted-light">
                          {r} realizada(s){f ? ` · ${f} falta(s)` : ''}
                          {m ? ` · ${m} remarcada(s)` : ''}
                          {c ? ` · ${c} cancelada(s)` : ''}
                        </p>
                      </div>
                      <ul className="divide-y divide-surface-soft rounded-lg border border-surface-soft">
                        {list.map((s) => (
                          <li key={s.id}>
                            <Link href={osHref(base, `/agenda/sessao/${s.id}`)} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-soft/30">
                              <span className="text-sm tabular-nums text-ice">{whenLabel(s.startsAt, tz, { withWeekday: true })}</span>
                              <StatusBadge status={s.status} conflict={s.needsReschedule} rescheduled={s.rescheduled} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card title="Cobranças">
            {invoices.length === 0 ? (
              <Empty>Nenhuma cobrança aprovada ainda. O fechamento é feito em Financeiro.</Empty>
            ) : (
              <ul className="divide-y divide-surface-soft">
                {invoices.map((i) => (
                  <li key={i.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="capitalize text-ice">{monthName(i.competence)}</span>
                    <span className="tabular-nums text-ice">{formatCents(i.total_cents)}</span>
                    <span className="text-xs uppercase tracking-wider text-muted-light">{i.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Frequência e agenda">
            <form action={actionSavePlan} className="space-y-3">
              <input type="hidden" name="patient_id" value={patient.id} />
              <label className="block space-y-1">
                <span className={labelClass}>Frequência</span>
                <select name="frequency" defaultValue={plan?.frequency ?? 'semanal'} className={inputClass}>
                  {Object.entries(FREQUENCY_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={labelClass}>Dia preferido</span>
                  <select name="weekday" defaultValue={plan?.preferred_weekday ?? ''} className={inputClass}>
                    <option value="">—</option>
                    {WEEKDAY_NAMES.map((n, i) => (
                      <option key={n} value={i}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Horário</span>
                  <input type="time" name="time" defaultValue={plan?.preferred_time?.slice(0, 5) ?? ''} className={inputClass} />
                </label>
              </div>
              <label className="block space-y-1">
                <span className={labelClass}>Referência da quinzena</span>
                <input type="date" name="anchor" defaultValue={plan?.anchor_date ?? ''} className={inputClass} />
              </label>
              <Button variant="secondary" className="w-full">
                Salvar frequência
              </Button>
            </form>
            {plan && plan.frequency !== 'avulso' ? (
              <form action={actionProposeMonth} className="mt-4 space-y-2 border-t border-surface-soft pt-4">
                <input type="hidden" name="patient_id" value={patient.id} />
                <p className="text-sm text-muted-light">
                  {FREQUENCY_LABEL[plan.frequency as Frequency]}
                  {plan.preferred_weekday !== null ? `, ${WEEKDAY_NAMES[plan.preferred_weekday].toLowerCase()}` : ''}
                  {plan.preferred_time ? ` às ${plan.preferred_time.slice(0, 5)}` : ''}.
                </p>
                <select name="competence" defaultValue={nextMonth} className={inputClass}>
                  <option value={thisMonth}>{monthName(thisMonth)}</option>
                  <option value={nextMonth}>{monthName(nextMonth)}</option>
                </select>
                <Button className="w-full">Propor horários do mês</Button>
                <p className="text-xs text-muted">A secretária reserva os horários e prepara a mensagem. Você aprova o envio em Hoje.</p>
              </form>
            ) : null}
          </Card>

          <Card title="Valor e forma de cobrança">
            <form action={actionAddPrice} className="space-y-3">
              <input type="hidden" name="patient_id" value={patient.id} />
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={labelClass}>Forma</span>
                  <select name="billing_mode" defaultValue={currentPrice?.billing_mode ?? 'avulso'} className={inputClass}>
                    <option value="avulso">Por sessão</option>
                    <option value="assinatura">Assinatura</option>
                    <option value="pacote">Pacote de sessões</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Valor (R$)</span>
                  <input name="amount" inputMode="decimal" required placeholder="300,00" className={inputClass} />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Sessões no plano</span>
                  <input name="included" type="number" min={0} placeholder="assinatura ou pacote" className={inputClass} />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Excedente (R$)</span>
                  <input name="extra" inputMode="decimal" placeholder="só assinatura" className={inputClass} />
                </label>
              </div>
              <label className="block space-y-1">
                <span className={labelClass}>Vale a partir de</span>
                <input name="valid_from" type="date" required defaultValue={todayKey} className={inputClass} />
              </label>
              <label className="flex items-start gap-2 text-sm text-muted-light">
                <input type="checkbox" name="charge_no_show" className="mt-1 accent-[var(--color-gold)]" /> Contrato prevê cobrar falta
              </label>
              <Button variant="secondary" className="w-full">
                Salvar valor
              </Button>
            </form>
            {prices.length > 0 ? (
              <ul className="mt-4 space-y-1 border-t border-surface-soft pt-3 text-xs text-muted-light">
                {prices.map((p) => (
                  <li key={p.id}>
                    {formatCents(p.amount_cents)} {p.billing_mode === 'assinatura' ? '/mês' : p.billing_mode === 'pacote' ? `/pacote de ${p.sessions_included} sessões` : '/sessão'} · {p.valid_from.split('-').reverse().join('/')}
                    {p.valid_to ? ` até ${p.valid_to.split('-').reverse().join('/')}` : ' em diante'}
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>

          <Card title="Dados">
            <form action={actionUpdatePatient} className="space-y-3">
              <input type="hidden" name="id" value={patient.id} />
              <label className="block space-y-1">
                <span className={labelClass}>Nome</span>
                <input name="name" defaultValue={patient.name} required className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>WhatsApp</span>
                <input name="whatsapp" defaultValue={patient.whatsapp ?? ''} className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>E-mail</span>
                <input name="email" type="email" defaultValue={patient.email ?? ''} className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>CPF ou CNPJ (para cobrança no Asaas)</span>
                <input name="cpf_cnpj" inputMode="numeric" defaultValue={patient.cpf_cnpj ?? ''} placeholder="só números" className={inputClass} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={labelClass}>Status</span>
                  <select name="status" defaultValue={patient.status} className={inputClass}>
                    <option value="ativo">Ativo</option>
                    <option value="pausado">Pausado</option>
                    <option value="encerrado">Encerrado</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Modalidade</span>
                  <select name="modality" defaultValue={patient.modality} className={inputClass}>
                    <option value="online">Online</option>
                    <option value="presencial">Presencial</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className={labelClass}>Atende desde</span>
                <input name="started_on" type="date" defaultValue={patient.started_on ?? ''} className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Observação administrativa</span>
                <textarea name="admin_notes" rows={2} defaultValue={patient.admin_notes ?? ''} placeholder="Ex.: prefere manhã. Nada clínico aqui." className={inputClass} />
              </label>
              <label className="flex items-start gap-2 text-sm text-muted-light">
                <input type="checkbox" name="consent" defaultChecked={patient.whatsapp_consent} className="mt-1 accent-[var(--color-gold)]" />
                Autorizou mensagens de agenda pelo WhatsApp
              </label>
              <Button variant="secondary" className="w-full">
                Salvar dados
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
