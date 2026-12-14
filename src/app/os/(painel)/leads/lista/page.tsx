import type { Metadata } from 'next';
import { CrmLeadsTable } from '@/components/os/crm/CrmLeadsTable';
import { ButtonLink, PageTitle } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Todos os leads' };

export default async function ListaLeadsPage() {
  const base = await requireOsSession();
  return (
    <>
      <PageTitle
        title="Todos os leads"
        description="Busque, filtre, edite em lote ou crie um lead novo."
        actions={
          <>
            <ButtonLink href={osHref(base, '/leads/importar')}>Importar planilha</ButtonLink>
            <ButtonLink href={osHref(base, '/leads')}>Voltar ao funil</ButtonLink>
          </>
        }
      />
      <CrmLeadsTable base={base} />
    </>
  );
}
