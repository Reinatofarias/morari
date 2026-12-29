import { PROFESSIONAL_FIRST_NAME } from '@/lib/os/brand';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SessionRow } from '@/components/os/SessionRow';
import { TaskList } from '@/components/os/TaskList';
import { Card, Empty, Flash, SetupNotice, Stat } from '@/components/os/ui';
import { greetingFor, longDate, osHref } from '@/lib/os/config';
import { formatCents } from '@/lib/os/finance';
import { ago, phoneLabel } from '@/lib/os/format';
import { conversationsList, financeMonth, getSettingsSafe, openTasks, sessionsBetween, syncStatus } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone, mondayOfKey, wallTimeToUtc } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Hoje' };

export default async function HojePage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  const now = new Date();
  if (!settings) {
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight text-ice md:text-[28px]">Hoje</h1>
        <SetupNotice />
      </>
    );
  }
  const tz = settings.timezone;
  const todayKey = dateKeyInZone(now, tz);
  const dayStart = wallTimeToUtc(todayKey, '00:00', tz);
  const dayEnd = wallTimeToUtc(addDaysToKey(todayKey, 1), '00:00', tz);
  const monday = mondayOfKey(todayKey);
  const weekStart = wallTimeToUtc(monday, '00:00', tz);
  const weekEnd = wallTimeToUtc(addDaysToKey(monday, 7), '00:00', tz);

  const [today, week, tasks, conversations, finance, syncs] = await Promise.all([
    sessionsBetween(dayStart, dayEnd),
    sessionsBetween(weekStart, weekEnd),
    openTasks(30),
    conversationsList(),
    financeMonth(`${todayKey.slice(0, 7)}-01`, settings),
    syncStatus(),
  ]);
  const waiting = conversations.filter((c) => c.needs_reply).slice(0, 6);
  const urgent = tasks.filter((t) => t.priority === 'urgente').length;
  const done = finance.reduce((n, f) => n + f.preview.counts.realizadas, 0);
  const expected = finance.reduce((n, f) => n + (f.invoice?.total_cents ?? f.preview.totalCents), 0);
  const lastSync = syncs.map((s) => s.last_synced_at as string | null).filter((v): v is string => !!v).sort().at(-1) ?? null;
  const syncStale = !lastSync || now.getTime() - new Date(lastSync).getTime() > settings.syncMaxAgeMinutes * 60000;

  return (
    <>
      <header className="mb-6">
        <p className="text-sm first-cap text-muted-light">{longDate(now, tz)}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ice md:text-[28px]">{greetingFor(now, tz)}, {PROFESSIONAL_FIRST_NAME}</h1>
      </header>
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sessões hoje" value={today.length} hint={`${week.length} na semana`} />
        <Stat label="Para você decidir" value={tasks.length} hint={urgent ? `${urgent} urgente(s)` : 'nada urgente'} tone={urgent ? 'alert' : 'default'} />
        <Stat label="Realizadas no mês" value={done} />
        <Stat label="Previsto no mês" value={formatCents(expected)} tone="gold" />
      </div>

      {syncStale ? (
        <div className="mb-6 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          A agenda do Google não sincroniza {lastSync ? ago(lastSync) : 'ainda'}. Enquanto isso, o link público não confirma reservas.{' '}
          <Link href={osHref(base, '/agenda')} className="underline">
            Abrir agenda
          </Link>
        </div>
      ) : null}

      <div className="grid gap-5 *:min-w-0 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <Card
            title="Sessões de hoje"
            action={
              <Link href={osHref(base, '/agenda')} className="text-sm text-gold hover:underline">
                Agenda da semana
              </Link>
            }
          >
            {today.length === 0 ? (
              <Empty>Nenhuma sessão marcada para hoje.</Empty>
            ) : (
              <ul className="divide-y divide-surface-soft">
                {today.map((s) => (
                  <SessionRow key={s.id} s={s} tz={tz} base={base} back="/" />
                ))}
              </ul>
            )}
          </Card>
          <Card
            title="Esperando sua resposta"
            action={
              <Link href={osHref(base, '/conversas')} className="text-sm text-gold hover:underline">
                Conversas
              </Link>
            }
          >
            {waiting.length === 0 ? (
              <Empty>Ninguém esperando resposta.</Empty>
            ) : (
              <ul className="divide-y divide-surface-soft">
                {waiting.map((c) => (
                  <li key={c.id}>
                    <Link href={osHref(base, `/conversas?c=${c.id}`)} className="group flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ice group-hover:text-gold">{c.display_name ?? phoneLabel(c.external_id)}</span>
                        {c.last_preview ? <span className="block truncate text-xs text-muted-light">{c.last_preview}</span> : null}
                      </span>
                      <span className="shrink-0 text-xs text-muted-light">{ago(c.last_message_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="lg:col-span-2">
          <Card title="Para você decidir">
            <TaskList tasks={tasks} base={base} back="/" />
          </Card>
        </div>
      </div>
    </>
  );
}
