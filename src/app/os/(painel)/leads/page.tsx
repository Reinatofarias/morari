import { PROFESSIONAL_FIRST_NAME } from '@/lib/os/brand';
import type { Metadata } from 'next';
import { actionConvertLead, actionLogOutreach, actionMoveLead, actionOutreachReplied } from '@/app/os/actions';
import { Button, ButtonLink, Card, Empty, Flash, inputClass, labelClass, PageTitle, SetupNotice, Stat, Tabs } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { ago, phoneLabel } from '@/lib/os/format';
import { getSettingsSafe, leadsBoard } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Leads' };

const STAGE_DOT: Record<string, string> = {
  sky: 'bg-sky-400',
  violet: 'bg-violet-400',
  amber: 'bg-amber-400',
  orange: 'bg-orange-400',
  pink: 'bg-pink-400',
  emerald: 'bg-emerald-400',
  rose: 'bg-rose-400',
};

const SOURCE: Record<string, string> = { site: 'Site', agenda: 'Link de agenda', whatsapp: 'WhatsApp', instagram: 'Instagram', linkedin: 'LinkedIn', indicacao: 'Indicação' };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ aba?: string; ok?: string; erro?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const tab = sp.aba === 'metricas' ? 'metricas' : 'funil';
  const settings = await getSettingsSafe();
  if (!settings) {
    return (
      <>
        <PageTitle title="Leads" />
        <SetupNotice />
      </>
    );
  }
  const tz = settings.timezone;
  const board = await leadsBoard();
  const { stages, leads, outreach } = board;
  const open = stages.filter((s) => s.kind === 'open');
  const won = stages.find((s) => s.kind === 'won');

  return (
    <>
      <PageTitle
        title="Leads"
        description={`${leads.filter((l) => open.some((s) => s.id === l.stage_id) || !l.stage_id).length} em andamento`}
        actions={
          <>
            <ButtonLink href={osHref(base, '/leads/importar')}>Importar planilha</ButtonLink>
            <ButtonLink href={osHref(base, '/leads/lista')}>Todos os leads</ButtonLink>
            <ButtonLink href={osHref(base, '/leads/etapas')}>Etapas</ButtonLink>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />
      <Tabs
        active={tab}
        items={[
          { key: 'funil', label: 'Funil', href: osHref(base, '/leads') },
          { key: 'metricas', label: 'Prospecção', href: osHref(base, '/leads?aba=metricas') },
        ]}
      />

      {tab === 'funil' ? (
        stages.length === 0 ? (
          <Empty>As etapas do CRM ainda não foram criadas no banco.</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4 pb-2">
            <div className="flex min-w-max gap-4">
              {stages.map((stage) => {
                const items = leads.filter((l) => l.stage_id === stage.id || (!l.stage_id && stage.position === 0));
                const total = items.reduce((sum, l) => sum + Number(l.value ?? 0), 0);
                return (
                  <section key={stage.id} className="w-72 shrink-0 rounded-xl border border-surface-soft bg-surface">
                    <header className="flex items-center justify-between border-b border-surface-soft px-3 py-2.5">
                      <span className="flex items-center gap-2 text-sm font-semibold text-ice">
                        <span className={`h-2 w-2 rounded-full ${STAGE_DOT[stage.color] ?? 'bg-muted'}`} />
                        {stage.name}
                      </span>
                      <span className="text-xs tabular-nums text-muted-light">
                        {items.length}
                        {total ? ` · ${total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}` : ''}
                      </span>
                    </header>
                    <ul className="max-h-[560px] space-y-2 overflow-y-auto p-2">
                      {items.length === 0 ? <li className="px-2 py-4 text-center text-xs text-muted">Vazio</li> : null}
                      {items.map((lead) => (
                        <li key={lead.id} className="rounded-lg border border-surface-soft bg-background/40 p-3">
                          <a href={osHref(base, `/leads/${lead.id}`)} className="text-sm font-medium text-ice hover:text-gold">
                            {lead.name}
                          </a>
                          <p className="mt-0.5 text-xs text-muted-light">
                            {phoneLabel(lead.phone)} · {SOURCE[lead.source ?? ''] ?? lead.source ?? 'Sem origem'}
                          </p>
                          {lead.next_action ? (
                            <p className="mt-2 rounded bg-gold/10 px-2 py-1 text-xs text-gold">
                              Próximo passo: {lead.next_action}
                              {lead.next_action_at ? ` · ${new Date(lead.next_action_at).toLocaleDateString('pt-BR', { timeZone: tz })}` : ''}
                            </p>
                          ) : null}
                          <p className="mt-1.5 text-[11px] text-muted">{lead.last_contact_at ? `Último contato ${ago(lead.last_contact_at)}` : `Chegou ${ago(lead.created_at)}`}</p>
                          <div className="mt-2 flex gap-1.5">
                            <form action={actionMoveLead} className="flex flex-1 gap-1.5">
                              <input type="hidden" name="id" value={lead.id} />
                              <select name="stage_id" defaultValue={stage.id} aria-label="Mover para etapa" className={`${inputClass} py-1 text-xs`}>
                                {stages.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                              <Button variant="secondary" className="px-2 py-1 text-xs">
                                Mover
                              </Button>
                            </form>
                          </div>
                          {stage.kind !== 'lost' && stage.id !== won?.id ? (
                            <form action={actionConvertLead} className="mt-1.5">
                              <input type="hidden" name="id" value={lead.id} />
                              <Button variant="ghost" className="w-full px-2 py-1 text-xs text-gold">
                                Virou paciente →
                              </Button>
                            </form>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <Outreach outreach={outreach} leads={leads} />
      )}
    </>
  );
}

function daysAgo(n: number) {
  return new Date().getTime() - n * 86400000;
}

type OutreachRow = { id: string; lead_id: string | null; script_key: string; channel: string; sender: string | null; sent_at: string; replied_at: string | null; meeting_booked_at: string | null };

function Outreach({ outreach, leads }: { outreach: OutreachRow[]; leads: { id: string; name: string }[] }) {
  const since = daysAgo(30);
  const recent = outreach.filter((o) => new Date(o.sent_at).getTime() >= since);
  const replied = recent.filter((o) => o.replied_at).length;
  const booked = recent.filter((o) => o.meeting_booked_at).length;
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—');

  // Agrupa por roteiro + canal para comparar o que funciona
  const groups = new Map<string, { script: string; channel: string; sent: number; replied: number; booked: number }>();
  for (const o of recent) {
    const k = `${o.script_key}|${o.channel}`;
    const g = groups.get(k) ?? { script: o.script_key, channel: o.channel, sent: 0, replied: 0, booked: 0 };
    g.sent++;
    if (o.replied_at) g.replied++;
    if (o.meeting_booked_at) g.booked++;
    groups.set(k, g);
  }
  const rows = [...groups.values()].sort((a, b) => b.replied / b.sent - a.replied / a.sent);
  const awaiting = recent.filter((o) => !o.replied_at).slice(0, 15);
  const leadName = (id: string | null) => leads.find((l) => l.id === id)?.name ?? '—';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Abordagens (30 dias)" value={recent.length} />
        <Stat label="Responderam" value={replied} hint={pct(replied, recent.length)} />
        <Stat label="Agendaram" value={booked} hint={pct(booked, recent.length)} tone="gold" />
        <Stat label="Sem resposta" value={recent.length - replied} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="O que está funcionando" className="lg:col-span-2">
          {rows.length === 0 ? (
            <Empty>Registre as abordagens ao lado para ver qual roteiro e canal respondem melhor.</Empty>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs font-medium text-muted-light">
                <tr>
                  <th className="py-2 font-medium">Roteiro</th>
                  <th className="py-2 font-medium">Canal</th>
                  <th className="py-2 text-right font-medium">Enviadas</th>
                  <th className="py-2 text-right font-medium">Resposta</th>
                  <th className="py-2 text-right font-medium">Agendou</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-soft">
                {rows.map((r) => (
                  <tr key={`${r.script}-${r.channel}`}>
                    <td className="py-2 text-ice">{r.script}</td>
                    <td className="py-2 capitalize text-muted-light">{r.channel}</td>
                    <td className="py-2 text-right tabular-nums text-ice">{r.sent}</td>
                    <td className="py-2 text-right tabular-nums text-ice">{pct(r.replied, r.sent)}</td>
                    <td className="py-2 text-right tabular-nums text-gold">{pct(r.booked, r.sent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Registrar abordagem">
          <form action={actionLogOutreach} className="space-y-3">
            <label className="block space-y-1">
              <span className={labelClass}>Lead (opcional)</span>
              <select name="lead_id" className={inputClass}>
                <option value="">—</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className={labelClass}>Canal</span>
                <select name="channel" className={inputClass}>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="instagram">Instagram</option>
                  <option value="linkedin">LinkedIn</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Quem enviou</span>
                <input name="sender" placeholder={PROFESSIONAL_FIRST_NAME} className={inputClass} />
              </label>
            </div>
            <label className="block space-y-1">
              <span className={labelClass}>Roteiro</span>
              <input name="script_key" required placeholder="Ex.: convite-diagnostico-v1" className={inputClass} />
            </label>
            <Button className="w-full">Registrar</Button>
          </form>
        </Card>
      </div>

      <Card title="Esperando resposta">
        {awaiting.length === 0 ? (
          <Empty>Nada pendente.</Empty>
        ) : (
          <ul className="divide-y divide-surface-soft">
            {awaiting.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="text-ice">
                  {leadName(o.lead_id)} <span className="text-muted-light">· {o.script_key} · {o.channel} · {ago(o.sent_at)}</span>
                </span>
                <form action={actionOutreachReplied}>
                  <input type="hidden" name="id" value={o.id} />
                  <Button variant="ghost" className="px-2 py-1 text-xs">
                    Respondeu
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-muted">
        Instagram e LinkedIn não têm integração oficial gratuita para mensagens de prospecção. O registro aqui é manual por enquanto (Fase 4 do plano avalia a automação).
      </p>
    </div>
  );
}
