import type { Metadata } from 'next';
import { GuideIndex } from '@/components/os/guide/GuideIndex';
import { PageTitle } from '@/components/os/ui';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Como usar' };
export const dynamic = 'force-dynamic';

export default async function AjudaPage() {
  await requireOsSession();
  return (
    <>
      <PageTitle title="Como usar" description="O guia abre cada tela e explica o que fazer nela. Nada é alterado enquanto ele está aberto." />
      <GuideIndex />
    </>
  );
}
