'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { checkAdminPassword } from '@/lib/admin-auth';
import {
  aggregateThemes,
  analyzeEvolution,
  approveRecord,
  createRecord,
  discardRecord,
  generateContentIdeas,
  logClinicalAccess,
  recordConsent,
  summarizeTranscript,
  type ConsentKind,
  type EvolutionAnalysis,
  type SessionSummary,
} from '@/lib/os/clinical';
import { CLINICAL_COOKIE, CLINICAL_UNLOCK_MINUTES, clinicalToken } from '@/lib/os/clinical-gate';
import { osHref } from '@/lib/os/config';
import { getDb } from '@/lib/os/db';
import { assertOsSession, getOsBase } from '@/lib/os/server';

function str(form: FormData, key: string) {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}
function lines(form: FormData, key: string) {
  return str(form, key)
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

async function back(path: string, message: string, kind: 'ok' | 'erro' = 'ok'): Promise<never> {
  const base = await getOsBase();
  const [p, hash] = path.split('#');
  const sep = p.includes('?') ? '&' : '?';
  redirect(`${osHref(base, p)}${sep}${kind}=${encodeURIComponent(message)}${hash ? `#${hash}` : ''}`);
}

const ERROS: Record<string, string> = {
  prontuario_trancado: 'O prontuário trancou. Digite a senha de novo.',
  sem_consentimento_processamento_ia: 'Falta o consentimento do paciente para transcrição e resumo por IA.',
  transcricao_curta_demais: 'A transcrição está curta demais para um resumo.',
  poucos_registros_aprovados: 'São necessários pelo menos 2 registros aprovados para analisar a evolução.',
  chave_clinica_ausente: 'Falta a chave de criptografia do prontuário (CLINICAL_DATA_KEY) no servidor.',
  sql_fase4_pendente: 'Rode o SQL da fase 4 no Supabase.',
  sem_temas: 'Informe ou selecione pelo menos um tema.',
};
function fail(e: unknown) {
  const m = (e as Error).message ?? 'erro';
  if (/zero.?data.?retention|no providers/i.test(m)) return 'Nenhum provedor de IA sem retenção de dados disponível agora. Tente mais tarde.';
  return ERROS[m] ?? m;
}

// ------------------------------------------------------------------ Trava do prontuário

export async function actionUnlockClinical(form: FormData) {
  await assertOsSession();
  const next = str(form, 'next') || '/pacientes';
  if (!checkAdminPassword(form.get('senha'))) {
    await logClinicalAccess('desbloqueio_recusado', null);
    await back(next, 'Senha incorreta.', 'erro');
  }
  const exp = Date.now() + CLINICAL_UNLOCK_MINUTES * 60_000;
  const token = clinicalToken(exp);
  if (!token) await back(next, 'Login do painel não configurado.', 'erro');
  (await cookies()).set(CLINICAL_COOKIE, token!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: CLINICAL_UNLOCK_MINUTES * 60,
  });
  await logClinicalAccess('desbloqueio', null);
  const base = await getOsBase();
  redirect(osHref(base, next));
}

export async function actionLockClinical(form: FormData) {
  (await cookies()).delete(CLINICAL_COOKIE);
  const base = await getOsBase();
  redirect(osHref(base, str(form, 'next') || '/pacientes'));
}

// ------------------------------------------------------------------ Consentimentos

export async function actionRecordConsent(form: FormData) {
  const patientId = str(form, 'patient_id');
  const path = `/pacientes/${patientId}/prontuario#consentimentos`;
  try {
    const kind = str(form, 'kind') as ConsentKind;
    if (!['gravacao', 'processamento_ia', 'conteudo_anonimizado'].includes(kind)) throw new Error('tipo_invalido');
    const method = str(form, 'method') || 'termo_assinado';
    await recordConsent(patientId, kind, str(form, 'granted') === 'sim', method, str(form, 'document_version') || null, str(form, 'notes') || null);
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(path, 'Consentimento registrado.');
}

// ------------------------------------------------------------------ Registros

async function patientNames(patientId: string): Promise<string[]> {
  const { data } = await getDb().from('os_patients').select('name').eq('id', patientId).single();
  return data?.name ? [data.name] : [];
}

export async function actionSummarizeSession(form: FormData) {
  const patientId = str(form, 'patient_id');
  const path = `/pacientes/${patientId}/prontuario`;
  let transcript = str(form, 'transcript');
  const file = form.get('arquivo');
  if (!transcript && file instanceof File && file.size > 0) {
    if (file.size > 2_000_000) await back(path, 'Arquivo grande demais (máx. 2 MB de texto).', 'erro');
    transcript = await file.text();
  }
  if (!transcript) await back(path, 'Cole a transcrição ou envie o arquivo do Meet.', 'erro');
  try {
    const extra = str(form, 'outros_nomes')
      .split(/[,;\n]/)
      .map((n) => n.trim())
      .filter(Boolean);
    const notes = str(form, 'anotacoes');
    const { summary, model } = await summarizeTranscript({
      patientId,
      transcript,
      knownNames: [...(await patientNames(patientId)), ...extra],
      professionalNotes: notes,
    });
    // A transcrição NÃO é guardada: só o rascunho do resumo, cifrado, para revisão.
    await createRecord({
      patientId,
      kind: 'registro_sessao',
      source: 'ia',
      sessionId: str(form, 'session_id') || null,
      recordDate: str(form, 'record_date') || undefined,
      themes: summary.temas,
      aiModel: model,
      content: { ...summary, anotacoes_profissional: notes || undefined },
    });
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(`${path}#registros`, 'Rascunho criado. Revise e aprove abaixo.');
}

export async function actionCreateNote(form: FormData) {
  const patientId = str(form, 'patient_id');
  const path = `/pacientes/${patientId}/prontuario`;
  const texto = str(form, 'texto');
  if (!texto) await back(path, 'Escreva a nota.', 'erro');
  try {
    await createRecord({
      patientId,
      kind: 'nota',
      source: 'manual',
      sessionId: str(form, 'session_id') || null,
      recordDate: str(form, 'record_date') || undefined,
      themes: str(form, 'temas').split(',').map((t) => t.trim()).filter(Boolean),
      content: { texto },
      approve: true, // escrita pelo próprio profissional
    });
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(`${path}#registros`, 'Nota salva no prontuário.');
}

export async function actionAnalyzeEvolution(form: FormData) {
  const patientId = str(form, 'patient_id');
  const path = `/pacientes/${patientId}/prontuario`;
  try {
    const { data: tools } = await getDb().from('os_clinical_tools').select('name, category, themes, description').eq('active', true).limit(200);
    const { analysis, model, basedOn } = await analyzeEvolution({ patientId, knownNames: await patientNames(patientId), tools: tools ?? [] });
    await createRecord({
      patientId,
      kind: 'analise_evolucao',
      source: 'ia',
      aiModel: model,
      themes: [],
      content: { ...analysis, observacao_geral: `${analysis.observacao_geral}\n\n(Baseada em ${basedOn} registros aprovados.)`.trim() } as EvolutionAnalysis,
    });
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(`${path}#registros`, 'Análise criada como rascunho. Revise abaixo.');
}

export async function actionApproveRecord(form: FormData) {
  const patientId = str(form, 'patient_id');
  const path = `/pacientes/${patientId}/prontuario#registros`;
  try {
    const kind = str(form, 'kind');
    const themes = str(form, 'temas').split(',').map((t) => t.trim()).filter(Boolean);
    if (kind === 'registro_sessao') {
      const revised: SessionSummary & { anotacoes_profissional?: string } = {
        resumo: str(form, 'resumo'),
        relato_paciente: lines(form, 'relato_paciente'),
        observacoes_profissional: lines(form, 'observacoes_profissional'),
        hipoteses_ia: lines(form, 'hipoteses_ia'),
        sugestoes_intervencao: lines(form, 'sugestoes_intervencao'),
        pontos_atencao: lines(form, 'pontos_atencao'),
        temas: themes,
        anotacoes_profissional: str(form, 'anotacoes_profissional') || undefined,
      };
      await approveRecord(str(form, 'record_id'), revised, themes);
    } else {
      await approveRecord(str(form, 'record_id'));
    }
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(path, 'Registro aprovado e guardado no prontuário.');
}

export async function actionDiscardRecord(form: FormData) {
  const patientId = str(form, 'patient_id');
  const path = `/pacientes/${patientId}/prontuario#registros`;
  try {
    await discardRecord(str(form, 'record_id'));
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(path, 'Rascunho descartado.');
}

// ------------------------------------------------------------------ Biblioteca e conteúdo

export async function actionSaveTool(form: FormData) {
  await assertOsSession();
  const name = str(form, 'name');
  if (!name) await back('/clinica', 'Dê um nome à ferramenta.', 'erro');
  const row = {
    name,
    category: str(form, 'category') || null,
    approach: str(form, 'approach') || null,
    themes: str(form, 'themes').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
    description: str(form, 'description') || null,
    how_to: str(form, 'how_to') || null,
    reference: str(form, 'reference') || null,
    active: str(form, 'active') !== 'nao',
  };
  const id = str(form, 'id');
  const db = getDb();
  const { error } = id ? await db.from('os_clinical_tools').update(row).eq('id', id) : await db.from('os_clinical_tools').insert(row);
  if (error) await back('/clinica', error.code === '42P01' ? ERROS.sql_fase4_pendente : error.message, 'erro');
  await back('/clinica', id ? 'Ferramenta atualizada.' : 'Ferramenta adicionada à biblioteca.');
}

export async function actionGenerateIdeas(form: FormData) {
  const path = '/clinica?aba=conteudo';
  try {
    const chosen = form.getAll('tema').filter((t): t is string => typeof t === 'string');
    const typed = str(form, 'temas_extra').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    // Só aceita temas que vieram da agregação (já filtrada) ou que o profissional digitou
    const allowed = new Set((await aggregateThemes()).map((t) => t.theme));
    const themes = [...new Set([...chosen.filter((t) => allowed.has(t)), ...typed])].slice(0, 12);
    const ideas = await generateContentIdeas(themes, str(form, 'publico'));
    if (ideas.length) {
      const { error } = await getDb()
        .from('os_content_ideas')
        .insert(ideas.map((i) => ({ format: i.formato, title: i.titulo, body: i.texto, themes: i.temas, status: 'ideia' })));
      if (error) throw new Error(error.message);
    }
  } catch (e) {
    await back(path, fail(e), 'erro');
  }
  await back(path, 'Ideias geradas. Revise antes de publicar.');
}

export async function actionIdeaStatus(form: FormData) {
  await assertOsSession();
  const status = str(form, 'status');
  if (!['ideia', 'aprovada', 'publicada', 'descartada'].includes(status)) await back('/clinica?aba=conteudo', 'Status inválido.', 'erro');
  await getDb().from('os_content_ideas').update({ status }).eq('id', str(form, 'id'));
  await back('/clinica?aba=conteudo', 'Atualizado.');
}
