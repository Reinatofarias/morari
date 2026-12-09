import type { Metadata } from 'next';
import { requireOsSession } from '@/lib/os/server';
import Link from 'next/link';
import { ComingSoon, PageHeader } from '@/components/os/Panel';
import { SITE_URL } from '@/lib/constants';

export const metadata: Metadata = { title: 'Leads' };

export default async function LeadsPage() {
  await requireOsSession();
  return (
    <>
      <PageHeader title="Leads" description="Quem ainda não é paciente: funil, prospecção e métricas." />
      <div className="space-y-5">
        <ComingSoon phase="Fase 3">
          O funil de leads entra no OS com as métricas que você pediu: qual número, qual mensagem e qual script teve
          resposta.
        </ComingSoon>
        <p className="text-base text-muted-light">
          Enquanto isso, o CRM atual continua em{' '}
          <Link href={`${SITE_URL}/admin/crm`} className="text-gold hover:underline">
            matheusmorari.com.br/admin/crm
          </Link>
          .
        </p>
      </div>
    </>
  );
}
