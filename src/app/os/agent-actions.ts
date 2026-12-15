'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { AGENT_TOOLS, testAgent, type Agent } from '@/lib/os/agents';
import { audit, getDb, loadSettings } from '@/lib/os/db';
import { osHref } from '@/lib/os/config';
import { assertOsSession, getOsBase } from '@/lib/os/server';

function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

async function back(slug: string, message: string, kind: 'ok' | 'erro' = 'ok'): Promise<never> {
  const base = await getOsBase();
  redirect(`${osHref(base, `/configuracoes/agentes?a=${slug}`)}&${kind}=${encodeURIComponent(message)}`);
}

const TOOL_IDS = new Set<string>(AGENT_TOOLS.map((t) => t.id));
const MODEL_RE = /^[a-z0-9][a-z0-9.\-]{1,60}$/;
const HHMM = /^[0-2][0-9]:[0-5][0-9]$/;
const KEY_ENV = /^OPENAI_API_KEY[A-Z0-9_]*$/;

export async function actionSaveAgent(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const model = str(form, 'model_custom') || str(form, 'model');
  if (!MODEL_RE.test(model)) await back(slug, 'Modelo inválido.', 'erro');
  const update: Partial<Agent> = {
    name: str(form, 'name').slice(0, 60) || slug,
    enabled: form.get('enabled') === 'on',
    mode: str(form, 'mode') === 'automatico' ? 'automatico' : 'assistido',
    model,
    serve_patients: form.get('serve_patients') === 'on',
    serve_leads: form.get('serve_leads') === 'on',
    serve_unknown: form.get('serve_unknown') === 'on',
    instructions: str(form, 'instructions').slice(0, 8000),
    knowledge: str(form, 'knowledge').slice(0, 12000),
    tools: form.getAll('tools').map(String).filter((t) => TOOL_IDS.has(t)),
    handoff_keywords: str(form, 'handoff_keywords')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 30),
    max_auto_replies: Math.min(50, Math.max(1, Number(str(form, 'max_auto_replies')) || 8)),
    human_pause_hours: Math.min(168, Math.max(0, Number(str(form, 'human_pause_hours')) || 12)),
    examples: str(form, 'examples').slice(0, 6000),
    active_days: form
      .getAll('active_days')
      .map(Number)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    active_from: HHMM.test(str(form, 'active_from')) ? str(form, 'active_from') : '00:00',
    active_to: HHMM.test(str(form, 'active_to')) ? str(form, 'active_to') : '23:59',
    api_key_env: KEY_ENV.test(str(form, 'api_key_env')) ? str(form, 'api_key_env') : null,
  };
  const db = getDb();
  // Um contato só pode ter um agente: se outro já atende o mesmo público, avisa.
  if (update.enabled) {
    const { data: others } = await db.from('os_agents').select('slug, name, serve_patients, serve_leads, serve_unknown').eq('enabled', true).neq('slug', slug);
    const clash = (others ?? []).find(
      (o) => (o.serve_patients && update.serve_patients) || (o.serve_leads && update.serve_leads) || (o.serve_unknown && update.serve_unknown),
    );
    if (clash) await back(slug, `${clash.name} já atende parte desse público. Ajuste "Quem atende" em um dos dois.`, 'erro');
  }
  const { error } = await db.from('os_agents').update(update).eq('slug', slug);
  if (error) await back(slug, 'Não foi possível salvar.', 'erro');
  await audit('matheus', 'salvou_agente', 'agente', null, { slug, ligado: update.enabled, modo: update.mode, modelo: model });
  revalidatePath('/os', 'layout');
  await back(slug, update.enabled ? `Salvo. ${update.name} está ligado (${update.mode}).` : 'Salvo. O agente está desligado.');
}

export async function actionTestAgent(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const sample = str(form, 'sample').slice(0, 1000) || 'Oi, boa tarde! Queria saber como funcionam as sessões.';
  const { data } = await getDb().from('os_agents').select('*').eq('slug', slug).single();
  if (!data) await back(slug, 'Agente não encontrado.', 'erro');
  const r = await testAgent(data as Agent, await loadSettings(), sample);
  const base = await getOsBase();
  redirect(
    `${osHref(base, `/configuracoes/agentes?a=${slug}`)}&teste=${encodeURIComponent(sample)}&resposta=${encodeURIComponent(r.text)}${r.ok ? '' : '&falhou=1'}`,
  );
}


/** Opções do Assistente: resumo diário, avisos e transcrição de áudio de pacientes. */
export async function actionSaveAssistantOptions(form: FormData) {
  await assertOsSession();
  const at = str(form, 'daily_at');
  const { error } = await getDb()
    .from('os_settings')
    .update({
      assistant_daily_summary_at: HHMM.test(at) ? at : null,
      assistant_alerts: form.get('alerts') === 'on',
      transcribe_patient_audio: form.get('transcribe_patients') === 'on',
    })
    .eq('id', 1);
  if (error) await back('assistente', 'Rode o SQL dos agentes antes.', 'erro');
  await audit('matheus', 'salvou_opcoes_assistente', 'configuracoes', '1');
  revalidatePath('/os', 'layout');
  await back('assistente', 'Opções do assistente salvas.');
}
