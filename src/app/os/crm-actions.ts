'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { findDuplicates, isTemperature, TEMPERATURES } from '@/lib/os/crm';
import { osHref } from '@/lib/os/config';
import { audit, getDb } from '@/lib/os/db';
import { assertOsSession, getOsBase } from '@/lib/os/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Arrastar no quadro de temperatura. */
export async function moveLeadTemperature(id: string, temperature: string): Promise<{ ok: boolean; error?: string }> {
  await assertOsSession();
  if (!UUID.test(id) || !isTemperature(temperature)) return { ok: false, error: 'Movimento inválido.' };
  const db = getDb();
  const { error } = await db.from('crm_leads').update({ temperature, temperature_changed_at: new Date().toISOString() }).eq('id', id);
  if (error) return { ok: false, error: 'Não foi possível mover. Rode o SQL crm-v2 no Supabase.' };
  const label = TEMPERATURES.find((t) => t.key === temperature)?.label ?? temperature;
  await db.from('crm_activities').insert({ lead_id: id, type: 'sistema', content: `Temperatura: ${label}` });
  revalidatePath('/os/leads');
  return { ok: true };
}

/** Arrastar no funil de negócios. */
export async function moveLeadStage(id: string, stageId: string): Promise<{ ok: boolean; error?: string }> {
  await assertOsSession();
  if (!UUID.test(id) || !UUID.test(stageId)) return { ok: false, error: 'Movimento inválido.' };
  const db = getDb();
  const [{ data: lead }, { data: stages }] = await Promise.all([
    db.from('crm_leads').select('stage_id').eq('id', id).maybeSingle(),
    db.from('crm_stages').select('id, name'),
  ]);
  if (!lead) return { ok: false, error: 'Lead não encontrado.' };
  const name = (sid: string | null) => stages?.find((s) => s.id === sid)?.name ?? 'sem etapa';
  const { error } = await db.from('crm_leads').update({ stage_id: stageId, stage_changed_at: new Date().toISOString() }).eq('id', id);
  if (error) return { ok: false, error: 'Não foi possível mover.' };
  await db.from('crm_activities').insert({ lead_id: id, type: 'etapa', content: `Etapa alterada: ${name(lead.stage_id)} → ${name(stageId)}` });
  revalidatePath('/os/leads');
  return { ok: true };
}

async function back(path: string, message: string, kind: 'ok' | 'erro' = 'ok'): Promise<never> {
  const base = await getOsBase();
  const sep = path.includes('?') ? '&' : '?';
  redirect(`${osHref(base, path)}${sep}${kind}=${encodeURIComponent(message)}`);
}

/**
 * Junta contatos duplicados no mais antigo: completa os campos vazios, soma etiquetas e
 * notas, leva atividades, conversas e pacientes ligados, e apaga os repetidos.
 */
export async function actionMergeDuplicates(form: FormData) {
  await assertOsSession();
  const ids = form
    .getAll('ids')
    .map(String)
    .filter((v) => UUID.test(v));
  if (ids.length < 2 || form.get('confirmar') !== 'on') await back('/leads/lista?aba=duplicados', 'Marque “Confirmo” para juntar.', 'erro');
  const db = getDb();
  const { data: rows } = await db.from('crm_leads').select('*').in('id', ids);
  if (!rows || rows.length < 2) await back('/leads/lista?aba=duplicados', 'Contatos não encontrados.', 'erro');
  // Só junta se forem mesmo duplicados entre si (mesmo telefone ou e-mail)
  const groups = findDuplicates(rows!);
  if (groups.length !== 1 || groups[0].items.length !== rows!.length) await back('/leads/lista?aba=duplicados', 'Esses contatos não são duplicados entre si.', 'erro');
  const [keep, ...others] = groups[0].items;
  const patch: Record<string, unknown> = {};
  for (const field of ['email', 'phone', 'company', 'job_title', 'city', 'source', 'stage_id', 'value', 'next_action', 'next_action_at', 'last_contact_at', 'probability']) {
    if (keep[field] === null || keep[field] === undefined || keep[field] === '') {
      const found = others.find((o) => o[field] !== null && o[field] !== undefined && o[field] !== '');
      if (found) patch[field] = found[field];
    }
  }
  const tags = new Set<string>([...(keep.tags ?? []), ...others.flatMap((o) => o.tags ?? [])]);
  patch.tags = [...tags];
  const notes = [keep.notes, ...others.map((o) => o.notes)].filter(Boolean).join('\n\n');
  if (notes) patch.notes = notes.slice(0, 10000);
  const otherIds = others.map((o) => o.id as string);
  await db.from('crm_leads').update(patch).eq('id', keep.id);
  await db.from('crm_activities').update({ lead_id: keep.id }).in('lead_id', otherIds);
  await db.from('os_conversations').update({ lead_id: keep.id }).in('lead_id', otherIds);
  await db.from('os_outreach').update({ lead_id: keep.id }).in('lead_id', otherIds);
  await db.from('os_patients').update({ source_lead_id: keep.id }).in('source_lead_id', otherIds);
  const { error } = await db.from('crm_leads').delete().in('id', otherIds);
  if (error) await back('/leads/lista?aba=duplicados', 'Não foi possível apagar os repetidos. Nada foi perdido: tente de novo.', 'erro');
  await db.from('crm_activities').insert({ lead_id: keep.id, type: 'sistema', content: `Juntado com ${otherIds.length} contato(s) repetido(s).` });
  await audit('matheus', 'juntou_duplicados', 'lead', keep.id as string, { removidos: otherIds.length });
  revalidatePath('/os', 'layout');
  await back('/leads/lista?aba=duplicados', `Contatos juntados em ${keep.name}.`);
}

/** Marca um follow-up de contato como feito (limpa a próxima ação). */
export async function actionFollowupDone(form: FormData) {
  await assertOsSession();
  const id = String(form.get('id') ?? '');
  if (!UUID.test(id)) await back('/leads/lista?aba=followups', 'Contato inválido.', 'erro');
  const db = getDb();
  const { data } = await db.from('crm_leads').select('next_action').eq('id', id).maybeSingle();
  await db.from('crm_leads').update({ next_action: null, next_action_at: null, last_contact_at: new Date().toISOString() }).eq('id', id);
  await db.from('crm_activities').insert({ lead_id: id, type: 'tarefa', content: `Feito: ${data?.next_action ?? 'follow-up'}`, done: true });
  revalidatePath('/os/leads/lista');
  await back('/leads/lista?aba=followups', 'Follow-up concluído.');
}
