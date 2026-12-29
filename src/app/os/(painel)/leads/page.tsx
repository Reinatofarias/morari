import { PROFESSIONAL_FIRST_NAME } from '@/lib/os/brand';
import type { Metadata } from 'next';
import { actionLogOutreach, actionOutreachReplied } from '@/app/os/actions';
import { moveLeadStage, moveLeadTemperature } from '@/app/os/crm-actions';
import { Kanban } from '@/components/os/crm/Kanban';
import { chanceOf, columnTotals, TEMPERATURES } from '@/lib/os/crm';
import { resolvePeriod, type Period } from '@/lib/os/period';
import { Button, ButtonLink, Card, Empty, Flash, inputClass, labelClass, PageTitle, PeriodBar, SetupNotice, Stat, Tabs } from '@/components/os/ui';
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
  slate: 'bg-slate-400',
  blue: 'bg-blue-400',
  green: 'bg-green-400',
  red: 'bg-red-400',
  yellow: 'bg-yellow-400',
  purple: 'bg-purple-400',
};

const SOURCE: Record<string, string> = { site: 'Site', agenda: 'Link de agenda', whatsapp: 'WhatsApp', instagram: 'Instagram', linkedin: 'LinkedIn', indicacao: 'Indicação' };

type Tab = 'temperatura' | 'negocios' | 'metricas';

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ aba?: string; ok?: string; erro?: string; p?: string; de?: string; ate?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const tab: Tab = sp.aba === 'metricas' ? 'metricas' : sp.aba === 'negocios' ? 'negocios' : 'temperatura';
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
  const { stages, leads, outreach, ready } = board;
  const closed = new Set(stages.filter((s) => s.kind !== 'open').map((s) => s.id));
  const openCount = leads.filter((l) => !l.stage_id || !closed.has(l.stage_id)).length;
  const firstStage = stages[0]?.id ?? '';
  const sourceOf = (l: (typeof leads)[number]) => SOURCE[l.source ?? ''] ?? l.source ?? 'Sem origem';
  const nextBadge = (l: (typeof leads)[number]) =>
    l.next_action ? `${l.next_action}${l.next_action_at ? ` · ${new Date(l.next_action_at).toLocaleDateString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit' })}` : ''}` : null;
  const period = resolvePeriod(sp, tz);

  return (
    <>
      <PageTitle
        title="Leads"
        description={`${openCount} em andamento`}
        actions={
          <>
            <ButtonLink href={osHref(base, '/leads/importar')}>Importar planilha</ButtonLink>
            <ButtonLink href={osHref(base, '/leads/lista')}>Contatos</ButtonLink>
            <ButtonLink href={osHref(base, '/leads/etapas')}>Etapas</ButtonLink>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />
      <Tabs
        active={tab}
        items={[
          { key: 'temperatura', label: 'Temperatura', href: osHref(base, '/leads') },
          { key: 'negocios', label: 'Negócios', href: osHref(base, '/leads?aba=negocios') },
          { key: 'metricas', label: 'Prospecção', href: osHref(base, '/leads?aba=metricas') },
        ]}
      />
      {!ready && tab !== 'metricas' ? (
        <p className="mb-4 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
          Falta rodar o arquivo crm-v2-supabase.sql no Supabase para salvar temperatura e chance. Até lá, os movimentos podem falhar.
        </p>
      ) : null}

      {tab === 'temperatura' ? (
        <Kanban
          move={moveLeadTemperature}
          columns={TEMPERATURES.map((t) => ({ key: t.key, label: t.label, dot: t.dot, hint: t.hint }))}
          cards={leads.map((l) => ({
            id: l.id,
            column: l.temperature ?? 'novo',
            title: l.name,
            href: osHref(base, `/leads/${l.id}`),
            lines: [`${phoneLabel(l.phone)} · ${sourceOf(l)}`],
            badge: nextBadge(l),
            foot: l.last_contact_at ? `Último contato ${ago(l.last_contact_at)}` : `Chegou ${ago(l.created_at)}`,
          }))}
        />
      ) : tab === 'negocios' ? (
        stages.length === 0 ? (
          <Empty>As etapas do funil ainda não foram criadas. Crie em Etapas.</Empty>
        ) : (
          <>
            <DealsSummary stages={stages} leads={leads} />
            <Kanban
              move={moveLeadStage}
              showMoney
              columns={stages.map((s) => ({ key: s.id, label: s.name, dot: STAGE_DOT[s.color] ?? 'bg-muted', chance: s.probability }))}
              cards={leads.map((l) => {
                const stage = stages.find((s) => s.id === (l.stage_id ?? firstStage));
                return {
                  id: l.id,
                  column: l.stage_id ?? firstStage,
                  title: l.name,
                  href: osHref(base, `/leads/${l.id}`),
                  lines: [sourceOf(l)],
                  value: l.value === null ? null : Number(l.value),
                  chance: chanceOf(l, stage),
                  badge: nextBadge(l),
                };
              })}
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {leads.filter((l) => l.stage_id && !closed.has(l.stage_id)).length ? (
                <ConvertHint base={base} />
              ) : null}
            </div>
          </>
        )
      ) : (
        <>
          <PeriodBar period={period} href={(q) => osHref(base, `/leads?${new URLSearchParams({ aba: 'metricas', ...q }).toString()}`)} hidden={{ aba: 'metricas' }} />
          <Outreach outreach={outreach} leads={leads} period={period} />
        </>
      )}
    </>
  );
}

function money(n: number) {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
}

function DealsSummary({
  stages,
  leads,
}: {
  stages: { id: string; kind: string; probability: number | null }[];
  leads: { stage_id: string | null; value: number | null; probability: number | null }[];
}) {
  const open = stages.filter((s) => s.kind === 'open');
  const won = stages.filter((s) => s.kind === 'won').map((s) => s.id);
  let pipeline = 0;
  let weighted = 0;
  for (const s of open) {
    const t = columnTotals(
      leads.filter((l) => l.stage_id === s.id || (!l.stage_id && s.id === stages[0]?.id)),
      s,
    );
    pipeline += t.total;
    weighted += t.weighted;
  }
  const wonTotal = leads.filter((l) => l.stage_id && won.includes(l.stage_id)).reduce((a, l) => a + Number(l.value ?? 0), 0);
  const openDeals = leads.filter((l) => open.some((s) => s.id === l.stage_id) || !l.stage_id).length;
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Negócios em aberto" value={openDeals} />
      <Stat label="Valor em aberto" value={money(pipeline)} />
      <Stat label="Previsão (valor × chance)" value={money(weighted)} tone="gold" hint="Defina a chance de cada etapa em Etapas" />
      <Stat label="Ganhos" value={money(wonTotal)} />
    </div>
  );
}

function ConvertHint({ base }: { base: '' | '/os' }) {
  return (
    <p className="text-xs text-muted">
      A pessoa fechou? Clique no nome dela e depois em Transformar em paciente.{' '}
      <a className="text-gold hover:underline" href={osHref(base, '/leads/etapas')}>
        Ajustar chance por etapa
      </a>
    </p>
  );
}

type OutreachRow = { id: string; lead_id: string | null; script_key: string; channel: string; sender: string | null; sent_at: string; replied_at: string | null; meeting_booked_at: string | null };

function Outreach({ outreach, leads, period }: { outreach: OutreachRow[]; leads: { id: string; name: string }[]; period: Period }) {
  const recent = outreach.filter((o) => {
    const t = new Date(o.sent_at).getTime();
    return t >= period.from.getTime() && t < period.to.getTime();
  });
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
        <Stat label="Abordagens no período" value={recent.length} hint={period.label} />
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
        Leads do Instagram (comentário com palavra-chave), do Waalaxy e do n8n chegam sozinhos. Abordagens feitas à mão podem ser registradas aqui.
      </p>
    </div>
  );
}
