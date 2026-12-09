import type { Metadata } from 'next';
import { requireOsSession } from '@/lib/os/server';
import { ComingSoon, PageHeader } from '@/components/os/Panel';

export const metadata: Metadata = { title: 'Conversas' };

export default async function ConversasPage() {
  await requireOsSession();
  return (
    <>
      <PageHeader title="Conversas" description="WhatsApp, Instagram e LinkedIn num lugar só." />
      <ComingSoon phase="Fase 2">
        Aqui vão ficar as conversas com pacientes e leads, com a etiqueta de quem respondeu (você ou a secretária) e a
        transcrição dos áudios.
      </ComingSoon>
    </>
  );
}
