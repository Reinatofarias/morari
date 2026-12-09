import type { Metadata } from 'next';
import { requireOsSession } from '@/lib/os/server';
import { ComingSoon, PageHeader } from '@/components/os/Panel';

export const metadata: Metadata = { title: 'Pacientes' };

export default async function PacientesPage() {
  await requireOsSession();
  return (
    <>
      <PageHeader title="Pacientes" description="Frequência, próxima sessão e histórico de cada paciente." />
      <ComingSoon phase="Fase 3">
        Cada paciente vai ter uma linha do tempo com sessões realizadas, faltas e remarcações desde o início. Só dados
        administrativos: anotação clínica não fica aqui.
      </ComingSoon>
    </>
  );
}
