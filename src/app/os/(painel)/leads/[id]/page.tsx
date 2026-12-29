import type { Metadata } from 'next';
import { CrmLeadDetail } from '@/components/os/crm/CrmLeadDetail';
import { Flash } from '@/components/os/ui';
import { getDb } from '@/lib/os/db';
import { findPatientOfLead } from '@/lib/os/lead-patient';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Ficha do lead' };

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const base = await requireOsSession();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { data: lead } = await getDb().from('crm_leads').select('id, phone').eq('id', id).maybeSingle();
  const patientId = lead ? await findPatientOfLead(lead) : null;
  return (
    <>
      <Flash ok={sp.ok} erro={sp.erro} />
      <CrmLeadDetail id={id} base={base} patientId={patientId} />
    </>
  );
}
