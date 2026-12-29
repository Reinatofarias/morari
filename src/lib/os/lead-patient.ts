import { getDb, toE164 } from './db';

/** Ficha de paciente que já existe para este lead: pelo vínculo ou pelo mesmo WhatsApp. */
export async function findPatientOfLead(lead: { id: string; phone: string | null }): Promise<string | null> {
  const db = getDb();
  const linked = await db.from('os_patients').select('id').eq('source_lead_id', lead.id).order('created_at').limit(1).maybeSingle();
  if (linked.data) return linked.data.id as string;
  const phone = toE164(lead.phone);
  if (!phone) return null;
  const { data } = await db.from('os_patients').select('id').eq('whatsapp', phone).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}
