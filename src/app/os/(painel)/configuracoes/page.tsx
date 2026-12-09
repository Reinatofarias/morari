import type { Metadata } from 'next';
import { requireOsSession } from '@/lib/os/server';
import { Panel, PageHeader } from '@/components/os/Panel';
import { OS_TIMEZONE } from '@/lib/os/config';

export const metadata: Metadata = { title: 'Configurações' };

const ZONE_LABEL: Record<string, string> = {
  'America/Porto_Velho': 'Rondônia (UTC-4)',
  'America/Sao_Paulo': 'Brasília (UTC-3)',
};

export default async function ConfiguracoesPage() {
  await requireOsSession();
  return (
    <>
      <PageHeader title="Configurações" />
      <Panel title="Fuso do consultório">
        <p className="text-base text-ice">{ZONE_LABEL[OS_TIMEZONE] ?? OS_TIMEZONE}</p>
        <p className="mt-1 text-sm text-muted-light">
          Todos os horários do OS aparecem neste fuso. Para mudar, ajuste a variável OS_TIMEZONE.
        </p>
      </Panel>
    </>
  );
}
