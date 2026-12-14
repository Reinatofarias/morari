import type { Metadata } from 'next';
import { CrmLeadDetail } from '@/components/os/crm/CrmLeadDetail';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Ficha do lead' };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const base = await requireOsSession();
  const { id } = await params;
  return <CrmLeadDetail id={id} base={base} />;
}
