// Prontuário e IA clínica (fase 4).
//
// Regras que este módulo garante:
// * Conteúdo clínico só entra e sai do banco cifrado (clinical-crypto).
// * Toda leitura e escrita passa por assertClinicalAccess e fica em os_clinical_access.
// * IA só com consentimento "processamento_ia" vigente, texto desidentificado antes do envio
//   e provedor sem retenção de dados (zeroDataRetention no AI Gateway).
// * A IA separa relato do paciente, observação do profissional, hipótese e sugestão,
//   e nunca afirma diagnóstico. Todo resultado nasce como rascunho para o profissional revisar.
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { decryptClinical, encryptClinical } from './clinical-crypto';
import { assertClinicalAccess } from './clinical-gate';
import { getDb } from './db';

export const CLINICAL_MODEL = 'anthropic/claude-sonnet-5.5';

export type ConsentKind = 'gravacao' | 'processamento_ia' | 'conteudo_anonimizado';
export const CONSENT_LABEL: Record<ConsentKind, string> = {
  gravacao: 'Gravação das sessões',
  processamento_ia: 'Transcrição e resumo por IA',
  conteudo_anonimizado: 'Temas gerais em conteúdo educativo (sem identificação)',
};

export type RecordKind = 'nota' | 'registro_sessao' | 'analise_evolucao';
export type RecordStatus = 'rascunho' | 'aprovado' | 'descartado';

// ------------------------------------------------------------------ Esquemas da IA

const lista = (descricao: string) => z.array(z.string()).describe(descricao);

export const sessionSummarySchema = z.object({
  resumo: z.string().describe('Resumo neutro da sessão em até 6 frases, sem nomes próprios.'),
  relato_paciente: lista('O que o paciente RELATOU, em terceira pessoa ("relata que..."). Só o que foi dito.'),
  observacoes_profissional: lista('O que o PROFISSIONAL disse ou observou explicitamente na sessão. Vazio se não houver.'),
  hipoteses_ia: lista('Hipóteses da IA para o profissional avaliar, começando por "Hipótese:". Nunca diagnóstico.'),
  sugestoes_intervencao: lista('Possíveis intervenções ou ferramentas para o profissional avaliar, começando por "Sugestão:".'),
  temas: z.array(z.string()).max(6).describe('Até 6 temas genéricos em 1 a 3 palavras (ex.: "ansiedade", "luto"). Sem dados pessoais.'),
  pontos_atencao: lista('Sinais que merecem atenção imediata (ex.: risco). Vazio se não houver.'),
});
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

const fonte = z.enum(['relato_paciente', 'observacao_profissional', 'hipotese_ia']);
const itemComFonte = z.object({ texto: z.string(), fonte });

export const evolutionSchema = z.object({
  temas_recorrentes: z.array(itemComFonte),
  mudancas_relatadas: z.array(itemComFonte),
  objetivos_trabalhados: z.array(itemComFonte),
  dificuldades_recorrentes: z.array(itemComFonte),
  evolucoes_percebidas: z.array(itemComFonte),
  pontos_investigar: z.array(z.string()).describe('Começando por "Hipótese:" ou "Investigar:". Nunca diagnóstico.'),
  sugestoes_ferramentas: z
    .array(z.object({ ferramenta: z.string(), motivo: z.string(), da_biblioteca: z.boolean() }))
    .describe('Sugestões para avaliação do profissional. Prefira itens da biblioteca.'),
  observacao_geral: z.string(),
});
export type EvolutionAnalysis = z.infer<typeof evolutionSchema>;

export type NoteContent = { texto: string };

export type RecordContent =
  | { kind: 'nota'; data: NoteContent }
  | { kind: 'registro_sessao'; data: SessionSummary & { anotacoes_profissional?: string } }
  | { kind: 'analise_evolucao'; data: EvolutionAnalysis };

// ------------------------------------------------------------------ Desidentificação

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Remove dados que identificam alguém antes de enviar texto para a IA:
 * nomes conhecidos (paciente, familiares informados), telefones, e-mails, CPF, CEP e links.
 * Não substitui o cuidado humano: nomes de terceiros não informados podem permanecer.
 */
export function deidentify(text: string, names: string[] = []): string {
  // Primeiro os padrões (e-mail, CPF...), depois os nomes, para um não quebrar o outro
  let out = text
    .replace(/https?:\/\/\S+/g, '[LINK]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[EMAIL]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]')
    .replace(/(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/g, '[TELEFONE]')
    .replace(/\b\d{5}-?\d{3}\b/g, '[CEP]');
  const parts = new Set<string>();
  for (const n of names) {
    const clean = n.trim();
    if (!clean) continue;
    parts.add(clean);
    for (const p of clean.split(/\s+/)) if (p.length >= 3 && !/^(da|de|do|das|dos)$/i.test(p)) parts.add(p);
  }
  for (const p of [...parts].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`(?<![\\p{L}])${escapeRegex(p)}(?![\\p{L}])`, 'giu'), '[PESSOA]');
  }
  return out;
}

/** Tira marcações de tempo e nomes de falante de transcrições do Meet (.vtt/.sbv/.txt). */
export function cleanTranscript(raw: string): string {
  return raw
    .replace(/^WEBVTT.*$/m, '')
    .replace(/^\d+\s*$/gm, '')
    .replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}.*$/gm, '')
    .replace(/^\s*\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?\s*$/gm, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ------------------------------------------------------------------ Acessos e consentimentos

export async function logClinicalAccess(action: string, patientId: string | null, recordId: string | null = null, detail: Record<string, unknown> = {}) {
  const { error } = await getDb().from('os_clinical_access').insert({ action, patient_id: patientId, record_id: recordId, detail });
  if (error) console.error('[os-clinical] registro de acesso falhou', error.code ?? error.message);
}

export type ConsentState = Record<ConsentKind, { granted: boolean; at: string; method: string; documentVersion: string | null } | null>;

export async function consentsFor(patientId: string): Promise<ConsentState> {
  await assertClinicalAccess();
  const { data, error } = await getDb()
    .from('os_clinical_consents')
    .select('kind, granted, method, document_version, created_at')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.code === '42P01' ? 'sql_fase4_pendente' : error.message);
  const out: ConsentState = { gravacao: null, processamento_ia: null, conteudo_anonimizado: null };
  for (const row of data ?? []) {
    const k = row.kind as ConsentKind;
    if (!out[k]) out[k] = { granted: row.granted, at: row.created_at, method: row.method, documentVersion: row.document_version };
  }
  return out;
}

export async function recordConsent(patientId: string, kind: ConsentKind, granted: boolean, method: string, documentVersion: string | null, notes: string | null) {
  await assertClinicalAccess();
  const { error } = await getDb()
    .from('os_clinical_consents')
    .insert({ patient_id: patientId, kind, granted, method, document_version: documentVersion, notes });
  if (error) throw new Error(error.message);
  await logClinicalAccess(granted ? 'consentimento_registrado' : 'consentimento_revogado', patientId, null, { kind, method });
}

async function requireConsent(patientId: string, kind: ConsentKind) {
  const c = await consentsFor(patientId);
  if (!c[kind]?.granted) throw new Error(`sem_consentimento_${kind}`);
}

// ------------------------------------------------------------------ Registros

export type ClinicalRecordView = {
  id: string;
  kind: RecordKind;
  status: RecordStatus;
  source: 'manual' | 'ia';
  recordDate: string;
  sessionId: string | null;
  themes: string[];
  aiModel: string | null;
  approvedAt: string | null;
  createdAt: string;
  content: RecordContent['data'] | null;
  decryptError?: string;
};

export async function listRecords(patientId: string, opts: { includeDiscarded?: boolean } = {}): Promise<ClinicalRecordView[]> {
  await assertClinicalAccess();
  let q = getDb()
    .from('os_clinical_records')
    .select('id, kind, status, source, record_date, session_id, themes, ai_model, approved_at, created_at, content_enc')
    .eq('patient_id', patientId)
    .order('record_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (!opts.includeDiscarded) q = q.neq('status', 'descartado');
  const { data, error } = await q;
  if (error) throw new Error(error.code === '42P01' ? 'sql_fase4_pendente' : error.message);
  await logClinicalAccess('ver_prontuario', patientId, null, { registros: data?.length ?? 0 });
  return (data ?? []).map((r) => {
    let content: ClinicalRecordView['content'] = null;
    let decryptError: string | undefined;
    try {
      content = decryptClinical<RecordContent['data']>(r.content_enc);
    } catch (e) {
      decryptError = (e as Error).message;
    }
    return {
      id: r.id,
      kind: r.kind,
      status: r.status,
      source: r.source,
      recordDate: r.record_date,
      sessionId: r.session_id,
      themes: r.themes ?? [],
      aiModel: r.ai_model,
      approvedAt: r.approved_at,
      createdAt: r.created_at,
      content,
      decryptError,
    };
  });
}

export async function createRecord(input: {
  patientId: string;
  kind: RecordKind;
  content: RecordContent['data'];
  source: 'manual' | 'ia';
  sessionId?: string | null;
  recordDate?: string;
  themes?: string[];
  aiModel?: string | null;
  approve?: boolean;
}): Promise<string> {
  await assertClinicalAccess();
  const now = new Date().toISOString();
  const { data, error } = await getDb()
    .from('os_clinical_records')
    .insert({
      patient_id: input.patientId,
      kind: input.kind,
      source: input.source,
      session_id: input.sessionId ?? null,
      record_date: input.recordDate ?? now.slice(0, 10),
      themes: (input.themes ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8),
      ai_model: input.aiModel ?? null,
      content_enc: encryptClinical(input.content),
      status: input.approve ? 'aprovado' : 'rascunho',
      approved_at: input.approve ? now : null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  await logClinicalAccess('criar_registro', input.patientId, data.id, { kind: input.kind, source: input.source, aprovado: !!input.approve });
  return data.id;
}

/** Aprova um rascunho, podendo gravar a versão revisada pelo profissional. */
export async function approveRecord(recordId: string, revised?: RecordContent['data'], themes?: string[]) {
  await assertClinicalAccess();
  const db = getDb();
  const { data: rec, error } = await db.from('os_clinical_records').select('patient_id, status').eq('id', recordId).single();
  if (error) throw new Error(error.message);
  if (rec.status !== 'rascunho') throw new Error('registro_ja_resolvido');
  const update: Record<string, unknown> = { status: 'aprovado', approved_at: new Date().toISOString() };
  if (revised) update.content_enc = encryptClinical(revised);
  if (themes) update.themes = themes.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8);
  const { error: upErr } = await db.from('os_clinical_records').update(update).eq('id', recordId).eq('status', 'rascunho');
  if (upErr) throw new Error(upErr.message);
  await logClinicalAccess('aprovar_registro', rec.patient_id, recordId, { revisado: !!revised });
}

export async function discardRecord(recordId: string) {
  await assertClinicalAccess();
  const db = getDb();
  const { data: rec, error } = await db.from('os_clinical_records').select('patient_id, status').eq('id', recordId).single();
  if (error) throw new Error(error.message);
  if (rec.status !== 'rascunho') throw new Error('so_rascunho_pode_ser_descartado');
  await db.from('os_clinical_records').update({ status: 'descartado' }).eq('id', recordId);
  await logClinicalAccess('descartar_registro', rec.patient_id, recordId);
}

export async function accessLog(patientId: string, limit = 30) {
  await assertClinicalAccess();
  const { data } = await getDb()
    .from('os_clinical_access')
    .select('action, actor, detail, created_at')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return data ?? [];
}

// ------------------------------------------------------------------ IA

const SYSTEM_BASE = `Você é um assistente de documentação clínica para um psicólogo no Brasil.
Regras obrigatórias:
- Você apoia o profissional. Nunca substitui o julgamento clínico.
- Nunca afirme diagnóstico. Hipóteses começam com "Hipótese:" e sugestões com "Sugestão:".
- Separe com rigor o que o paciente relatou, o que o profissional observou e o que é inferência sua.
- Não invente fatos. Se algo não aparece no texto, não inclua.
- Os textos foram desidentificados: [PESSOA], [TELEFONE] etc. Nunca tente reconstruir identidades.
- Escreva em português do Brasil, linguagem técnica e respeitosa, frases curtas.`;

function gatewayOptions() {
  // Só provedores com acordo de retenção zero recebem o conteúdo
  return { gateway: { zeroDataRetention: true } };
}

export async function summarizeTranscript(input: {
  patientId: string;
  transcript: string;
  knownNames: string[];
  professionalNotes?: string;
}): Promise<{ summary: SessionSummary; model: string }> {
  await assertClinicalAccess();
  await requireConsent(input.patientId, 'processamento_ia');
  const clean = deidentify(cleanTranscript(input.transcript), input.knownNames).slice(0, 120_000);
  if (clean.length < 200) throw new Error('transcricao_curta_demais');
  const notes = input.professionalNotes ? deidentify(input.professionalNotes, input.knownNames).slice(0, 8000) : '';
  await logClinicalAccess('ia_resumo_sessao', input.patientId, null, { caracteres: clean.length, modelo: CLINICAL_MODEL });
  const { output } = await generateText({
    model: CLINICAL_MODEL,
    system: SYSTEM_BASE,
    providerOptions: gatewayOptions(),
    output: Output.object({ schema: sessionSummarySchema }),
    prompt: `Organize o registro desta sessão de psicoterapia.
${notes ? `Anotações do profissional (são observações dele):\n${notes}\n\n` : ''}Transcrição desidentificada:
"""
${clean}
"""`,
  });
  return { summary: output, model: CLINICAL_MODEL };
}

export async function analyzeEvolution(input: {
  patientId: string;
  knownNames: string[];
  tools: { name: string; category: string | null; themes: string[]; description: string | null }[];
}): Promise<{ analysis: EvolutionAnalysis; model: string; basedOn: number }> {
  await assertClinicalAccess();
  await requireConsent(input.patientId, 'processamento_ia');
  const records = (await listRecords(input.patientId)).filter((r) => r.status === 'aprovado' && r.content && r.kind !== 'analise_evolucao');
  if (records.length < 2) throw new Error('poucos_registros_aprovados');
  const history = records
    .slice(0, 40)
    .reverse()
    .map((r) => `### ${r.recordDate} (${r.kind === 'nota' ? 'nota do profissional' : 'registro de sessão'})\n${deidentify(JSON.stringify(r.content), input.knownNames)}`)
    .join('\n\n')
    .slice(0, 150_000);
  const library = input.tools.length
    ? input.tools.map((t) => `- ${t.name}${t.category ? ` (${t.category})` : ''}${t.themes.length ? ` [${t.themes.join(', ')}]` : ''}${t.description ? `: ${t.description.slice(0, 200)}` : ''}`).join('\n')
    : '(biblioteca vazia)';
  await logClinicalAccess('ia_analise_evolucao', input.patientId, null, { registros: records.length, modelo: CLINICAL_MODEL });
  const { output } = await generateText({
    model: CLINICAL_MODEL,
    system: SYSTEM_BASE,
    providerOptions: gatewayOptions(),
    output: Output.object({ schema: evolutionSchema }),
    prompt: `Analise a evolução do acompanhamento a partir dos registros aprovados, do mais antigo ao mais recente.
Em cada item, marque a fonte: relato_paciente, observacao_profissional ou hipotese_ia.
Para sugestões de ferramentas, prefira a biblioteca do profissional (da_biblioteca = true) e explique o motivo.

Biblioteca de ferramentas:
${library}

Registros:
${history}`,
  });
  return { analysis: output, model: CLINICAL_MODEL, basedOn: records.length };
}

// ------------------------------------------------------------------ Conteúdo (sem pacientes)

export const contentIdeasSchema = z.object({
  ideias: z
    .array(
      z.object({
        formato: z.enum(['reels', 'carrossel', 'roteiro', 'faq', 'educativo']),
        titulo: z.string(),
        texto: z.string().describe('Roteiro ou tópicos. Conteúdo educativo geral, sem casos, falas ou histórias de pacientes.'),
        temas: z.array(z.string()).max(4),
      }),
    )
    .max(10),
});

/**
 * Conta temas de registros aprovados SÓ de pacientes com consentimento "conteudo_anonimizado".
 * Devolve apenas temas que aparecem em pelo menos `minPatients` pacientes diferentes,
 * para que nenhum tema aponte para uma pessoa.
 */
export async function aggregateThemes(minPatients = 3): Promise<{ theme: string; patients: number }[]> {
  await assertClinicalAccess();
  const db = getDb();
  const { data: consents } = await db.from('os_clinical_consents').select('patient_id, kind, granted, created_at').eq('kind', 'conteudo_anonimizado').order('created_at', { ascending: false });
  const latest = new Map<string, boolean>();
  for (const c of consents ?? []) if (!latest.has(c.patient_id)) latest.set(c.patient_id, c.granted);
  const allowed = [...latest].filter(([, g]) => g).map(([id]) => id);
  if (allowed.length === 0) return [];
  const { data } = await db.from('os_clinical_records').select('patient_id, themes').eq('status', 'aprovado').in('patient_id', allowed);
  const byTheme = new Map<string, Set<string>>();
  for (const r of data ?? []) for (const t of r.themes ?? []) {
    if (!byTheme.has(t)) byTheme.set(t, new Set());
    byTheme.get(t)!.add(r.patient_id);
  }
  await logClinicalAccess('agregar_temas_conteudo', null, null, { pacientes: allowed.length });
  return [...byTheme]
    .map(([theme, set]) => ({ theme, patients: set.size }))
    .filter((t) => t.patients >= minPatients)
    .sort((a, b) => b.patients - a.patients)
    .slice(0, 20);
}

export async function generateContentIdeas(themes: string[], audience: string) {
  await assertClinicalAccess();
  if (themes.length === 0) throw new Error('sem_temas');
  const { output } = await generateText({
    model: CLINICAL_MODEL,
    system: `Você cria ideias de conteúdo educativo de saúde mental para o Instagram de um psicólogo brasileiro.
Regras: nada de casos, falas, histórias ou detalhes de pacientes; conteúdo geral e psicoeducativo; respeite o
Código de Ética do Psicólogo (sem promessas de cura, sem sensacionalismo, sem autodiagnóstico). Português do Brasil.`,
    providerOptions: gatewayOptions(),
    output: Output.object({ schema: contentIdeasSchema }),
    prompt: `Temas gerais frequentes no consultório (agregados, sem pacientes): ${themes.join(', ')}.
Público: ${audience || 'adultos interessados em saúde mental'}.
Sugira até 8 ideias variadas entre reels, carrossel, roteiro de vídeo, perguntas frequentes e conteúdo educativo.`,
  });
  return output.ideias;
}
