import type { Metadata } from 'next';
import { CrmImportView } from '@/components/os/crm/CrmImportView';
import { ButtonLink, PageTitle } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Importar leads' };

export default async function ImportarLeadsPage() {
  const base = await requireOsSession();
  return (
    <>
      <PageTitle
        title="Importar planilha"
        description="Envie um arquivo do Excel (.xlsx) ou CSV. Você escolhe as colunas, a etapa e o que fazer com leads repetidos."
        actions={<ButtonLink href={osHref(base, '/leads')}>Voltar ao funil</ButtonLink>}
      />
      <CrmImportView base={base} />
    </>
  );
}
