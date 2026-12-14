import type { Metadata } from 'next';
import Link from 'next/link';
import { randomUUID } from 'crypto';
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw, Sparkles } from 'lucide-react';
import { actionCreateBlock, actionCreateSession, actionRemoveBlock, actionSyncNow } from '@/app/os/actions';
import { WeekGrid } from '@/components/os/WeekGrid';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle, SetupNotice } from '@/components/os/ui';
import { SITE_URL } from '@/lib/constants';
import { osHref } from '@/lib/os/config';
import { ago, whenLabel } from '@/lib/os/format';
import { blocksBetween, getSettingsSafe, googleBusyBetween, patientOptions, sessionsBetween, syncStatus, workHoursSafe } from '@/lib/os/queries';
import { parseMatheusCommand } from '@/lib/os/intent';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone, mondayOfKey, overlaps, wallTimeToUtc, type Interval } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Agenda' };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ semana?: string; ok?: string; erro?: string; comando?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  if (!settings) {
    return (
      <>
        <PageTitle title="Agenda" />
        <SetupNotice />
      </>
    );
  }
  const tz = settings.timezone;
  const now = new Date();
  const todayKey = dateKeyInZone(now, tz);
  const monday = mondayOfKey(/^\d{4}-\d{2}-\d{2}$/.test(sp.semana ?? '') ? sp.semana! : todayKey);
  const from = wallTimeToUtc(monday, '00:00', tz);
  const to = wallTimeToUtc(addDaysToKey(monday, 7), '00:00', tz);

  const [sessions, blocks, busy, syncs, workHours, patients] = await Promise.all([
    sessionsBetween(from, to),
    blocksBetween(from, to),
    googleBusyBetween(from, to),
    syncStatus(),
    workHoursSafe(),
    patientOptions(),
  ]);

  const firstHour = Math.min(8, ...workHours.map((w) => Number(w.start.slice(0, 2))));
  const lastHour = Math.max(19, ...workHours.map((w) => Math.ceil(Number(w.end.slice(0, 2)) + Number(w.end.slice(3)) / 60)));
  const lastSync = syncs.map((s) => s.last_synced_at as string | null).filter((v): v is string => !!v).sort().at(-1) ?? null;
  const syncError = syncs.find((s) => s.last_error)?.last_error as string | undefined;
  const stale = !lastSync || now.getTime() - new Date(lastSync).getTime() > settings.syncMaxAgeMinutes * 60000;
  const conflicts = sessions.filter((s) => s.needsReschedule);
  const weekLabel = `${monday.split('-').reverse().slice(0, 2).join('/')} a ${addDaysToKey(monday, 6).split('-').reverse().slice(0, 2).join('/')}`;
  const publicLink = `${SITE_URL}/agendar`;

  // Bloqueio por comando: lê o texto, mostra o período e as sessões afetadas, e só bloqueia na confirmação.
  const commandText = (sp.comando ?? '').trim().slice(0, 300);
  const parsed = commandText ? parseMatheusCommand(commandText, todayKey) : null;
  const command = parsed && parsed.ok ? parsed.command : null;
  let affected: Awaited<ReturnType<typeof sessionsBetween>> = [];
  if (command) {
    const ranges: Interval[] = [];
    if (command.startTime && command.endTime) {
      for (let key = command.fromKey; key <= command.toKey; key = addDaysToKey(key, 1)) {
        ranges.push({ start: wallTimeToUtc(key, command.startTime, tz), end: wallTimeToUtc(key, command.endTime, tz) });
      }
    } else {
      ranges.push({ start: wallTimeToUtc(command.fromKey, '00:00', tz), end: wallTimeToUtc(addDaysToKey(command.toKey, 1), '00:00', tz) });
    }
    const inPeriod = await sessionsBetween(ranges[0].start, ranges[ranges.length - 1].end);
    affected = inPeriod.filter(
      (s) =>
        ['agendada', 'confirmada', 'proposta'].includes(s.status) &&
        ranges.some((r) => overlaps(r, { start: new Date(s.startsAt), end: new Date(s.endsAt) })),
    );
  }
  const keyLabel = (k: string) => new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${k}T12:00:00Z`));

  return (
    <>
      <PageTitle
        title="Agenda"
        description={`Semana de ${weekLabel}`}
        actions={
          <>
            <Link href={osHref(base, `/agenda?semana=${addDaysToKey(monday, -7)}`)} aria-label="Semana anterior" className="rounded-lg border border-surface-soft p-2 text-ice hover:border-gold/60">
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <Link href={osHref(base, '/agenda')} className="rounded-lg border border-surface-soft px-3 py-2 text-sm text-ice hover:border-gold/60">
              Hoje
            </Link>
            <Link href={osHref(base, `/agenda?semana=${addDaysToKey(monday, 7)}`)} aria-label="Próxima semana" className="rounded-lg border border-surface-soft p-2 text-ice hover:border-gold/60">
              <ChevronRight className="h-4 w-4" />
            </Link>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      <section className="mb-6 rounded-xl border border-surface-soft bg-surface p-4 os-shadow">
        <form method="get" className="flex flex-col gap-2 sm:flex-row">
          <input type="hidden" name="semana" value={monday} />
          <label className="relative flex-1">
            <span className="sr-only">Comando para bloquear a agenda</span>
            <Sparkles aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gold" />
            <input
              name="comando"
              defaultValue={commandText}
              maxLength={300}
              autoComplete="off"
              placeholder="Ex.: Tenho compromisso médico quinta às 10h · Não vou atender na próxima sexta"
              className={`${inputClass} pl-9`}
            />
          </label>
          <Button variant="secondary">Ver o que muda</Button>
        </form>

        {parsed && !parsed.ok ? (
          <p className="mt-3 text-sm text-amber-200">
            {'question' in parsed ? parsed.question : 'Não reconheci um pedido de bloqueio. Comece com "bloqueia", "tenho compromisso" ou "não vou atender".'}
          </p>
        ) : null}

        {command ? (
          <div className="mt-4 rounded-lg border border-surface-soft bg-background p-4">
            <p className="text-sm text-ice">
              <span className="font-semibold">Bloquear </span>
              {command.fromKey === command.toKey ? keyLabel(command.fromKey) : `de ${keyLabel(command.fromKey)} a ${keyLabel(command.toKey)}`}
              {command.startTime ? `, das ${command.startTime} às ${command.endTime}` : ', dia inteiro'}
              {command.reason ? ` · motivo: ${command.reason}` : ''}
            </p>
            {command.assumedEnd ? <p className="mt-1 text-xs text-muted-light">Você disse só a hora de início. Considerei 1 hora; ajuste no formulário abaixo se precisar.</p> : null}
            {affected.length > 0 ? (
              <div className="mt-3 rounded-lg border border-rose-400/40 bg-rose-400/10 p-3 text-sm text-rose-100">
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle aria-hidden className="h-4 w-4" /> {affected.length} atendimento(s) neste período
                </p>
                <ul className="mt-2 space-y-1">
                  {affected.map((a) => (
                    <li key={a.id} className="flex flex-wrap justify-between gap-2">
                      <span>{a.name}</span>
                      <span className="font-mono tabular-nums">{whenLabel(a.startsAt, tz, { withWeekday: true })}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs">Nada é cancelado. Eles ficam marcados como &quot;Remarcar&quot; e aparecem em Hoje para você escolher novos horários.</p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-emerald-200">Nenhum atendimento é afetado.</p>
            )}
            <form action={actionCreateBlock} className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="back" value={`/agenda?semana=${mondayOfKey(command.fromKey)}`} />
              <input type="hidden" name="date" value={command.fromKey} />
              <input type="hidden" name="date_to" value={command.toKey} />
              {command.startTime ? (
                <>
                  <input type="hidden" name="from" value={command.startTime} />
                  <input type="hidden" name="to" value={command.endTime ?? ''} />
                </>
              ) : (
                <input type="hidden" name="all_day" value="on" />
              )}
              <input type="hidden" name="reason" value={command.reason ?? ''} />
              <Button>{affected.length ? 'Bloquear mesmo assim' : 'Confirmar bloqueio'}</Button>
              <Link href={osHref(base, `/agenda?semana=${monday}`)} className="inline-flex h-9 items-center rounded-lg px-3.5 text-sm text-muted-light hover:text-ice">
                Cancelar
              </Link>
            </form>
          </div>
        ) : null}
      </section>

      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-light">
        <Legend className="border-sky-400/60 bg-sky-400/15" label="Agendada" />
        <Legend className="border-emerald-400/60 bg-emerald-400/15" label="Confirmada" />
        <Legend className="border-gold/60 bg-gold/15" label="Realizada" />
        <Legend className="border-dashed border-violet-400/60 bg-violet-400/10" label="Proposta" />
        <Legend className="border-rose-500 bg-rose-500/25" label="Precisa remarcar" />
        <Legend className="border-surface-soft bg-surface-soft/60" label="Ocupado no Google" />
        <Legend className="border-surface-soft" label="Bloqueado" />
      </div>

      <WeekGrid mondayKey={monday} tz={tz} base={base} sessions={sessions} blocks={blocks} busy={busy} startHour={firstHour} endHour={Math.min(lastHour + 1, 24)} todayKey={todayKey} />

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Card title="Marcar sessão">
          {patients.length === 0 ? (
            <Empty>Cadastre um paciente primeiro.</Empty>
          ) : (
            <form action={actionCreateSession} className="space-y-3">
              <input type="hidden" name="key" value={randomUUID()} />
              <input type="hidden" name="back" value={`/agenda?semana=${monday}`} />
              <label className="block space-y-1">
                <span className={labelClass}>Paciente</span>
                <select name="patient_id" required className={inputClass}>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={labelClass}>Dia</span>
                  <input type="date" name="date" required defaultValue={todayKey} className={inputClass} />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Horário</span>
                  <input type="time" name="time" required className={inputClass} />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-light">
                <input type="checkbox" name="confirmed" className="accent-[var(--color-gold)]" /> Já confirmada com o paciente
              </label>
              <Button className="w-full">Marcar</Button>
            </form>
          )}
        </Card>

        <Card title="Bloquear período">
          <form action={actionCreateBlock} className="space-y-3">
            <input type="hidden" name="back" value={`/agenda?semana=${monday}`} />
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className={labelClass}>De</span>
                <input type="date" name="date" required defaultValue={todayKey} className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Até</span>
                <input type="date" name="date_to" className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Das</span>
                <input type="time" name="from" defaultValue="14:00" className={inputClass} />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Às</span>
                <input type="time" name="to" defaultValue="16:00" className={inputClass} />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm text-muted-light">
              <input type="checkbox" name="all_day" className="accent-[var(--color-gold)]" /> Dia inteiro
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Motivo (só você vê)</span>
              <input name="reason" placeholder="Ex.: consulta médica" className={inputClass} />
            </label>
            <Button className="w-full">Bloquear</Button>
            <p className="text-xs text-muted">Também dá para escrever o pedido no campo do topo da Agenda ou mandar pelo WhatsApp.</p>
          </form>
        </Card>

        <div className="space-y-5">
          <Card title="Google Agenda">
            <p className={`text-sm ${stale ? 'text-amber-200' : 'text-emerald-200'}`}>
              {lastSync ? `Sincronizado ${ago(lastSync)}` : 'Ainda não sincronizado'}
              {stale ? ' · link público pausado' : ''}
            </p>
            {syncError ? <p className="mt-1 text-xs text-rose-200">Último erro: {syncError}</p> : null}
            <form action={actionSyncNow} className="mt-3">
              <Button variant="secondary" className="w-full">
                <RefreshCw aria-hidden className="h-4 w-4" /> Sincronizar agora
              </Button>
            </form>
          </Card>
          <Card title="Link público">
            <p className="break-all text-sm text-gold">{publicLink}</p>
            <p className="mt-1 text-xs text-muted-light">Mostra só horários livres. Nunca mostra nomes nem motivos.</p>
          </Card>
        </div>
      </div>

      {conflicts.length > 0 || blocks.length > 0 ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {conflicts.length > 0 ? (
            <Card title="Precisam remarcar">
              <ul className="divide-y divide-surface-soft">
                {conflicts.map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-2.5">
                    <span className="text-sm text-ice">{s.name}</span>
                    <Link href={osHref(base, `/agenda/sessao/${s.id}`)} className="text-sm text-gold hover:underline">
                      {whenLabel(s.startsAt, tz, { withWeekday: true })}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {blocks.length > 0 ? (
            <Card title="Bloqueios da semana">
              <ul className="divide-y divide-surface-soft">
                {blocks.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-sm text-ice">
                      {whenLabel(b.starts_at, tz, { withWeekday: true })} → {whenLabel(b.ends_at, tz)}
                      {b.reason ? <span className="text-muted-light"> · {b.reason}</span> : null}
                    </span>
                    <form action={actionRemoveBlock}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="back" value={`/agenda?semana=${monday}`} />
                      <Button variant="ghost" className="px-2 py-1 text-xs">
                        Remover
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-sm border ${className}`} />
      {label}
    </span>
  );
}
