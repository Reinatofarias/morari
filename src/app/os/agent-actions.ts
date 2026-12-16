'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { AGENT_TOOLS, builderChat, testAgent, type Agent, type BuilderTurn } from '@/lib/os/agents';
import { audit, getDb, loadSettings } from '@/lib/os/db';
import { osHref } from '@/lib/os/config';
import { assertOsSession, getOsBase } from '@/lib/os/server';

function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

async function back(slug: string, message: string, kind: 'ok' | 'erro' = 'ok', view?: string): Promise<never> {
  const base = await getOsBase();
  redirect(`${osHref(base, `/configuracoes/agentes?a=${slug}`)}${view ? `&v=${view}` : ''}&${kind}=${encodeURIComponent(message)}`);
}

type VersionFields = { instructions: string; knowledge: string; examples?: string | null };

/** Guarda uma versão do prompt (tolerante: se a tabela ainda não existe, ignora). */
async function recordVersion(slug: string, v: VersionFields, source: 'manual' | 'criador' | 'restaurado', note?: string) {
  await getDb()
    .from('os_agent_versions')
    .insert({ agent_slug: slug, instructions: v.instructions, knowledge: v.knowledge, examples: v.examples ?? '', source, note: note ?? null });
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
  const { data: before } = await db.from('os_agents').select('instructions, knowledge, examples').eq('slug', slug).maybeSingle();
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
  if (
    before &&
    (before.instructions !== update.instructions || before.knowledge !== update.knowledge || (before.examples ?? '') !== (update.examples ?? ''))
  ) {
    await recordVersion(slug, { instructions: update.instructions!, knowledge: update.knowledge!, examples: update.examples }, 'manual');
  }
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
    `${osHref(base, `/configuracoes/agentes?a=${slug}&v=teste`)}&teste=${encodeURIComponent(sample)}&resposta=${encodeURIComponent(r.text)}${r.ok ? '' : '&falhou=1'}`,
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


// ---------------------------------------------------------------- Criador (ajusta o prompt conversando)

async function loadAgent(slug: string): Promise<Agent> {
  const { data } = await getDb().from('os_agents').select('*').eq('slug', slug).maybeSingle();
  if (!data) return back(slug, 'Agente não encontrado.', 'erro');
  return data as Agent;
}

export async function actionBuilderSend(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const text = str(form, 'text').slice(0, 2000);
  if (!text) await back(slug, 'Escreva o que quer mudar.', 'erro', 'criador');
  const agent = await loadAgent(slug);
  const db = getDb();
  const { data: rows, error } = await db
    .from('os_agent_builder')
    .select('role, content, draft_instructions')
    .eq('agent_slug', slug)
    .order('created_at')
    .limit(60);
  if (error) await back(slug, 'Rode o crm-v2-supabase.sql antes de usar o Criador.', 'erro', 'criador');
  const history: BuilderTurn[] = (rows ?? []).map((r) => ({ role: r.role as BuilderTurn['role'], content: r.content }));
  const draft = [...(rows ?? [])].reverse().find((r) => r.draft_instructions)?.draft_instructions ?? agent.instructions;
  const r = await builderChat(agent, draft, history, text);
  if (!r.ok) await back(slug, r.error, 'erro', 'criador');
  const ok = r as Extract<typeof r, { ok: true }>;
  await db.from('os_agent_builder').insert([
    { agent_slug: slug, role: 'usuario', content: text },
    { agent_slug: slug, role: 'criador', content: ok.reply, draft_instructions: ok.instructions ?? draft },
  ]);
  revalidatePath('/os/configuracoes/agentes');
  const base = await getOsBase();
  redirect(`${osHref(base, `/configuracoes/agentes?a=${slug}&v=criador`)}`);
}

export async function actionBuilderApply(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const agent = await loadAgent(slug);
  const db = getDb();
  const { data } = await db
    .from('os_agent_builder')
    .select('draft_instructions')
    .eq('agent_slug', slug)
    .not('draft_instructions', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const next = (data?.draft_instructions ?? '').trim();
  if (!next || next === agent.instructions.trim()) await back(slug, 'Não há mudança para aplicar.', 'erro', 'criador');
  const { error } = await db.from('os_agents').update({ instructions: next.slice(0, 8000) }).eq('slug', slug);
  if (error) await back(slug, 'Não foi possível aplicar.', 'erro', 'criador');
  await recordVersion(slug, { instructions: next, knowledge: agent.knowledge, examples: agent.examples }, 'criador', 'Aplicado pelo Criador');
  await audit('matheus', 'aplicou_criador', 'agente', null, { slug });
  revalidatePath('/os', 'layout');
  await back(slug, 'Novas instruções aplicadas. A versão anterior ficou em Versões.', 'ok', 'criador');
}

export async function actionBuilderReset(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  await getDb().from('os_agent_builder').delete().eq('agent_slug', slug);
  await back(slug, 'Conversa do Criador reiniciada.', 'ok', 'criador');
}

export async function actionRestoreVersion(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const id = Number(str(form, 'id'));
  const db = getDb();
  const { data: v } = await db.from('os_agent_versions').select('instructions, knowledge, examples, created_at').eq('id', id).eq('agent_slug', slug).maybeSingle();
  if (!v) await back(slug, 'Versão não encontrada.', 'erro', 'versoes');
  const { error } = await db.from('os_agents').update({ instructions: v!.instructions, knowledge: v!.knowledge, examples: v!.examples ?? '' }).eq('slug', slug);
  if (error) await back(slug, 'Não foi possível restaurar.', 'erro', 'versoes');
  await recordVersion(slug, v!, 'restaurado', `Restaurada a versão de ${new Date(v!.created_at).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}`);
  await audit('matheus', 'restaurou_versao_agente', 'agente', null, { slug, versao: id });
  revalidatePath('/os', 'layout');
  await back(slug, 'Versão restaurada.', 'ok', 'versoes');
}

// ---------------------------------------------------------------- Follow-up

export async function actionSaveFollowup(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const hours = str(form, 'followup_hours')
    .split(/[,;\s]+/)
    .map((h) => Math.round(Number(h)))
    .filter((h) => Number.isFinite(h) && h >= 1 && h <= 24 * 30)
    .slice(0, 6);
  const { error } = await getDb()
    .from('os_agents')
    .update({
      followup_enabled: form.get('followup_enabled') === 'on',
      followup_dynamic: form.get('followup_dynamic') === 'on',
      followup_hours: hours.length ? hours : [24, 72, 168],
      followup_guidance: str(form, 'followup_guidance').slice(0, 2000),
      followup_from: HHMM.test(str(form, 'followup_from')) ? str(form, 'followup_from') : '09:00',
      followup_to: HHMM.test(str(form, 'followup_to')) ? str(form, 'followup_to') : '19:00',
    })
    .eq('slug', slug);
  if (error) await back(slug, 'Rode o crm-v2-supabase.sql antes de configurar o follow-up.', 'erro', 'followup');
  await audit('matheus', 'salvou_followup_agente', 'agente', null, { slug });
  revalidatePath('/os', 'layout');
  await back(slug, 'Follow-up salvo.', 'ok', 'followup');
}

export async function actionCancelFollowup(form: FormData) {
  await assertOsSession();
  const slug = str(form, 'slug');
  const id = str(form, 'id');
  await getDb()
    .from('os_followups')
    .update({ status: 'cancelado', result: 'cancelado_pela_equipe', done_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'agendado');
  await back(slug, 'Retomada cancelada.', 'ok', 'followup');
}
