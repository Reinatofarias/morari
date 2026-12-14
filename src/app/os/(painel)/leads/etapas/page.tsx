import type { Metadata } from 'next';
import { CrmStagesEditor } from '@/components/os/crm/CrmStagesEditor';
import { PageTitle } from '@/components/os/ui';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Etapas do funil' };

export default async function EtapasPage() {
  const base = await requireOsSession();
  return (
    <>
      <PageTitle title="Etapas do funil" description="Renomeie, reordene e crie etapas do processo comercial." />
      <CrmStagesEditor base={base} />
    </>
  );
}
