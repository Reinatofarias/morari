// Entrada de leads por webhook (Waalaxy, n8n, formulários). Pura onde dá, para testar.
import { timingSafeEqual } from 'crypto';
import { getDb, toE164 } from './db';

export type InboundLead = {
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  city: string | null;
  linkedin_url: string | null;
  instagram: string | null;
  notes: string | null;
};

function pick(o: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 300);
    if (typeof v === 'number') return String(v);
  }
  return null;
}

/** Junta o objeto e objetos aninhados comuns (prospect, lead, data, contact) num só nível. */
function flatten(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const nest of ['data', 'lead', 'contact', 'prospect', 'body']) {
    const n = o[nest];
    if (n && typeof n === 'object' && !Array.isArray(n)) Object.assign(out, flatten(n));
  }
  for (const [k, v] of Object.entries(o)) if (typeof v !== 'object' || v === null) out[k] = v;
  // chaves sem diferença de maiúsculas, espaço ou _
  const norm: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(out)) norm[k.toLowerCase().replace(/[\s_-]+/g, '')] = v;
  return norm;
}

export function parseInboundLead(raw: unknown): InboundLead | null {
  const o = flatten(raw);
  const first = pick(o, ['firstname', 'primeironome']);
  const last = pick(o, ['lastname', 'sobrenome']);
  const name = pick(o, ['name', 'fullname', 'nome', 'nomecompleto']) ?? ([first, last].filter(Boolean).join(' ') || null);
  const email = pick(o, ['email', 'emailaddress', 'proemail', 'workemail', 'e-mail'])?.toLowerCase() ?? null;
  const phoneRaw = pick(o, ['phone', 'phonenumber', 'telefone', 'whatsapp', 'celular', 'mobile']);
  const linkedin = pick(o, ['linkedinurl', 'linkedinprofileurl', 'profileurl', 'linkedin', 'publicprofileurl', 'salesnavigatorurl']);
  const instagramRaw = pick(o, ['instagram', 'instagramusername', 'ig']);
  const finalName = name ?? email ?? (linkedin ? 'Contato do LinkedIn' : null);
  if (!finalName || (!email && !phoneRaw && !linkedin && !instagramRaw && !name)) return null;
  return {
    name: finalName.slice(0, 200),
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    phone: phoneRaw ? toE164(phoneRaw) : null,
    company: pick(o, ['company', 'companyname', 'empresa', 'organization']),
    job_title: pick(o, ['jobtitle', 'occupation', 'headline', 'cargo', 'title', 'position']),
    city: pick(o, ['city', 'location', 'cidade', 'localizacao']),
    linkedin_url: linkedin && /^https?:\/\//i.test(linkedin) ? linkedin.split('?')[0].replace(/\/+$/, '') : null,
    instagram: instagramRaw ? instagramRaw.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '').toLowerCase() : null,
    notes: pick(o, ['notes', 'observacoes', 'observacao', 'message', 'mensagem', 'replycontent', 'lastmessage']),
  };
}

export function leadsWebhookToken(): string | null {
  return process.env.OS_LEADS_WEBHOOK_TOKEN?.trim() || null;
}

export function isValidLeadsToken(given: string | null): boolean {
  const token = leadsWebhookToken();
  if (!token || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Cria ou atualiza o lead. Não duplica por LinkedIn, e-mail, telefone ou Instagram. */
export async function ingestLead(lead: InboundLead, origin: string): Promise<{ id: string; created: boolean }> {
  const db = getDb();
  const ors = [
    lead.linkedin_url ? `linkedin_url.eq.${lead.linkedin_url}` : null,
    lead.email ? `email.eq.${lead.email}` : null,
    lead.phone ? `phone.eq.${lead.phone}` : null,
    lead.instagram ? `instagram.eq.${lead.instagram}` : null,
  ].filter(Boolean) as string[];
  const source = origin.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'webhook';
  if (ors.length) {
    const { data: found } = await db.from('crm_leads').select('id, tags').or(ors.join(',')).limit(1).maybeSingle();
    if (found) {
      const patch: Record<string, unknown> = { last_contact_at: new Date().toISOString() };
      for (const k of ['email', 'phone', 'company', 'job_title', 'city', 'linkedin_url', 'instagram'] as const) if (lead[k]) patch[k] = lead[k];
      patch.tags = Array.from(new Set([...(found.tags ?? []), source]));
      await db.from('crm_leads').update(patch).eq('id', found.id);
      await db.from('crm_activities').insert({ lead_id: found.id, type: 'sistema', content: `Atualizado por ${source}${lead.notes ? `: ${lead.notes}` : ''}`.slice(0, 1000) });
      return { id: found.id, created: false };
    }
  }
  const { data: stage } = await db.from('crm_stages').select('id').order('position').limit(1).maybeSingle();
  const { notes, ...fields } = lead;
  const { data, error } = await db
    .from('crm_leads')
    .insert({ ...fields, source, tags: [source], stage_id: stage?.id ?? null, notes })
    .select('id')
    .single();
  if (error || !data) throw new Error(error?.message ?? 'falha_ao_criar_lead');
  await db.from('crm_activities').insert({ lead_id: data.id, type: 'sistema', content: `Chegou por ${source}.` });
  return { id: data.id, created: true };
}
