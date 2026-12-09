import type { Metadata } from 'next';
import { requireOsSession } from '@/lib/os/server';
import Link from 'next/link';
import { ComingSoon, PageHeader } from '@/components/os/Panel';
import { SITE_URL } from '@/lib/constants';

export const metadata: Metadata = { title: 'Agenda' };

export default async function AgendaPage() {
  await requireOsSession();
  return (
    <>
      <PageHeader title="Agenda" description="Sessões, bloqueios e o link público de agendamento." />
      <div className="space-y-5">
        <ComingSoon phase="Fase 1">
          A agenda nova sincroniza com o Google Agenda nos dois sentidos: um bloqueio feito por voz no celular tira o
          horário do link público.
        </ComingSoon>
        <p className="text-base text-muted-light">
          Enquanto isso, a agenda atual continua em{' '}
          <Link href={`${SITE_URL}/agenda/admin`} className="text-gold hover:underline">
            matheusmorari.com.br/agenda/admin
          </Link>
          .
        </p>
      </div>
    </>
  );
}
