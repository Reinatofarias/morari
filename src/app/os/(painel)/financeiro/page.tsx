import type { Metadata } from 'next';
import { FinanceView } from '@/components/os/FinanceView';
import { PageTitle, SetupNotice } from '@/components/os/ui';
import { asaasState } from '@/lib/os/asaas';
import { financeMonth, getSettingsSafe, recentAsaasEvents } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Financeiro' };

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
  const [rows, events] = await Promise.all([financeMonth(competence, settings), recentAsaasEvents()]);
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${competence}T12:00:00Z`));

  return (
    <FinanceView
      base={base}
      competence={competence}
      monthName={monthName}
      prev={prev}
      next={next}
      todayKey={todayKey}
      rows={rows}
      events={events}
      timezone={settings.timezone}
      asaas={asaasState()}
      sp={sp}
    />
  );
}
