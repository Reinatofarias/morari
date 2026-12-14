import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  actionAnalyzeEvolution,
  actionApproveRecord,
  actionCreateNote,
  actionDiscardRecord,
  actionLockClinical,
  actionRecordConsent,
  actionSummarizeSession,
} from '@/app/os/clinical-actions';
import { ClinicalLock } from '@/components/os/ClinicalLock';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle } from '@/components/os/ui';
import {
  accessLog,
  CONSENT_LABEL,
  consentsFor,
  listRecords,
  type ClinicalRecordView,
  type ConsentKind,
  type EvolutionAnalysis,
  type NoteContent,
  type SessionSummary,
} from '@/lib/os/clinical';
import { isClinicalKeyConfigured } from '@/lib/os/clinical-crypto';
import { isClinicalUnlocked } from '@/lib/os/clinical-gate';
import { osHref } from '@/lib/os/config';
import { whenLabel } from '@/lib/os/format';
import { getSettingsSafe, patientDetail } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Prontuário' };
export const dynamic = 'force-dynamic';

const KIND_LABEL = { nota: 'Nota do profissional', registro_sessao: 'Registro de sessão', analise_evolucao: 'Análise de evolução' } as const;
const FONTE = {
  relato_paciente: { label: 'Relato do paciente', cls: 'border-sky-400/40 text-sky-200' },
  observacao_profissional: { label: 'Observação do profissional', cls: 'border-emerald-400/40 text-emerald-200' },
  hipotese_ia: { label: 'Hipótese da IA', cls: 'border-violet-400/40 text-violet-200' },
} as const;
const ACTION_LABEL: Record<string, string> = {
  ver_prontuario: 'Abriu o prontuário',
  criar_registro: 'Criou registro',
  aprovar_registro: 'Aprovou registro',
  descartar_registro: 'Descartou rascunho',
  ia_resumo_sessao: 'Enviou transcrição desidentificada para resumo por IA',
  ia_analise_evolucao: 'Pediu análise de evolução à IA',
  consentimento_registrado: 'Registrou consentimento',
  consentimento_revogado: 'Registrou revogação de consentimento',
};

export default async function ProntuarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const base = await requireOsSession();
  const { id } = await params;
  const sp = await searchParams;
  const here = `/pacientes/${id}/prontuario`;
  const [settings, data] = await Promise.all([getSettingsSafe(), patientDetail(id)]);
  if (!data || !settings) notFound();
  const { patient, sessions } = data;
  const tz = settings.timezone;

  const header = (
    <>
      <Link href={osHref(base, `/pacientes/${id}`)} className="text-sm text-muted-light hover:text-ice">
        ← {patient.name}
      </Link>
      <PageTitle
        title="Prontuário"
        description={`${patient.name} · conteúdo cifrado, acesso registrado`}
        actions={
          (await isClinicalUnlocked()) ? (
            <form action={actionLockClinical}>
              <input type="hidden" name="next" value={here} />
              <Button variant="secondary">Trancar agora</Button>
            </form>
          ) : null
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />
    </>
  );

  if (!isClinicalKeyConfigured()) {
    return (
      <>
        {header}
        <Empty>Falta a chave de criptografia do prontuário (CLINICAL_DATA_KEY) no servidor. Sem ela nada clínico é gravado.</Empty>
      </>
    );
  }
  if (!(await isClinicalUnlocked())) {
    return (
      <>
        {header}
        <ClinicalLock next={here} />
      </>
    );
  }

  let consents: Awaited<ReturnType<typeof consentsFor>>;
  let records: ClinicalRecordView[];
  let log: Awaited<ReturnType<typeof accessLog>>;
  try {
    consents = await consentsFor(id);
    records = await listRecords(id);
    log = await accessLog(id);
  } catch (e) {
    const m = (e as Error).message;
    return (
      <>
        {header}
        <Empty>{m === 'sql_fase4_pendente' ? 'Rode o SQL da fase 4 (fase4-supabase.sql) no Supabase para ativar o prontuário.' : m}</Empty>
      </>
    );
  }

  const aiOk = !!consents.processamento_ia?.granted;
  const done = sessions.filter((s) => s.status === 'realizada').slice(-20).reverse();
  const drafts = records.filter((r) => r.status === 'rascunho');
  const approved = records.filter((r) => r.status === 'aprovado');

  return (
    <>
      {header}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card title="Registrar sessão com IA">
            {!aiOk ? (
              <p className="text-sm text-muted-light">
                Para usar a IA, registre antes o consentimento do paciente para <strong className="text-ice">transcrição e resumo por IA</strong> (ao lado).
              </p>
            ) : (
              <form action={actionSummarizeSession} className="space-y-4">
                <input type="hidden" name="patient_id" value={id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className={labelClass}>Sessão</span>
                    <select name="session_id" className={inputClass}>
                      <option value="">Sem vínculo</option>
                      {done.map((s) => (
                        <option key={s.id} value={s.id}>
                          {whenLabel(s.startsAt, tz, { withWeekday: true })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className={labelClass}>Data do registro</span>
                    <input type="date" name="record_date" className={inputClass} />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className={labelClass}>Transcrição do Meet (cole o texto)</span>
                  <textarea name="transcript" rows={6} className={inputClass} placeholder="Cole aqui a transcrição gerada pelo Google Meet…" />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Ou envie o arquivo (.txt, .vtt, .sbv)</span>
                  <input type="file" name="arquivo" accept=".txt,.vtt,.sbv,text/plain" className="block text-sm text-muted-light file:mr-3 file:rounded-md file:border-0 file:bg-surface-soft file:px-3 file:py-1.5 file:text-ice" />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Suas anotações da sessão (opcional)</span>
                  <textarea name="anotacoes" rows={3} className={inputClass} />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Outros nomes para esconder da IA (familiares, colegas), separados por vírgula</span>
                  <input name="outros_nomes" className={inputClass} placeholder="Ex.: Carla, João Pedro" />
                </label>
                <p className="text-xs text-muted">
                  Antes do envio, o OS troca o nome do paciente e os nomes acima por [PESSOA] e remove telefones, e-mails e CPF. A IA usada não guarda os dados
                  (retenção zero). A transcrição não fica salva: só o resumo, cifrado, como rascunho para você revisar.
                </p>
                <Button>Gerar rascunho do registro</Button>
              </form>
            )}
          </Card>

          <section id="registros" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ice">Rascunhos para revisar ({drafts.length})</h2>
              {aiOk ? (
                <form action={actionAnalyzeEvolution}>
                  <input type="hidden" name="patient_id" value={id} />
                  <Button variant="secondary" disabled={approved.filter((r) => r.kind !== 'analise_evolucao').length < 2}>
                    Analisar evolução com IA
                  </Button>
                </form>
              ) : null}
            </div>
            {drafts.length === 0 ? <Empty>Nenhum rascunho pendente.</Empty> : drafts.map((r) => <DraftCard key={r.id} r={r} patientId={id} />)}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-ice">Histórico aprovado ({approved.length})</h2>
            {approved.length === 0 ? <Empty>Nada aprovado ainda.</Empty> : approved.map((r) => <ApprovedCard key={r.id} r={r} />)}
          </section>
        </div>

        <aside className="space-y-5">
          <Card title="Consentimentos">
            <div id="consentimentos" className="space-y-4">
              {(Object.keys(CONSENT_LABEL) as ConsentKind[]).map((k) => {
                const c = consents[k];
                return (
                  <div key={k} className="space-y-1.5">
                    <p className="flex items-center gap-2 text-sm text-ice">
                      <span className={`h-2 w-2 rounded-full ${c?.granted ? 'bg-emerald-400' : c ? 'bg-rose-400' : 'bg-muted'}`} />
                      {CONSENT_LABEL[k]}
                    </p>
                    <p className="text-xs text-muted-light">
                      {c ? `${c.granted ? 'Autorizado' : 'Revogado'} em ${new Date(c.at).toLocaleDateString('pt-BR')}${c.documentVersion ? ` · termo ${c.documentVersion}` : ''}` : 'Não registrado'}
                    </p>
                    <form action={actionRecordConsent} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="patient_id" value={id} />
                      <input type="hidden" name="kind" value={k} />
                      <input type="hidden" name="granted" value={c?.granted ? 'nao' : 'sim'} />
                      {!c?.granted ? (
                        <>
                          <select name="method" className={`${inputClass} h-8 w-auto py-0 text-xs`}>
                            <option value="termo_assinado">Termo assinado</option>
                            <option value="digital">Aceite digital</option>
                            <option value="verbal_registrado">Verbal registrado</option>
                          </select>
                          <input name="document_version" placeholder="versão do termo" className={`${inputClass} h-8 w-28 py-0 text-xs`} />
                        </>
                      ) : null}
                      <Button variant={c?.granted ? 'ghost' : 'secondary'} className="h-8 text-xs">
                        {c?.granted ? 'Registrar revogação' : 'Registrar autorização'}
                      </Button>
                    </form>
                  </div>
                );
              })}
              <p className="text-xs text-muted">Cada mudança fica no histórico. Revogar o consentimento de IA bloqueia novos resumos na hora.</p>
            </div>
          </Card>

          <Card title="Nota manual">
            <form action={actionCreateNote} className="space-y-3">
              <input type="hidden" name="patient_id" value={id} />
              <textarea name="texto" rows={5} className={inputClass} placeholder="Evolução, observações, plano…" required />
              <input name="temas" className={inputClass} placeholder="Temas (opcional), separados por vírgula" />
              <input type="date" name="record_date" className={inputClass} />
              <Button className="w-full">Salvar nota</Button>
            </form>
          </Card>

          <Card title="Registro de acessos">
            <ul className="space-y-2 text-xs">
              {log.length === 0 ? <li className="text-muted">Nada ainda.</li> : null}
              {log.map((l, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="text-muted-light">{ACTION_LABEL[l.action] ?? l.action}</span>
                  <span className="shrink-0 font-mono text-muted">{whenLabel(l.created_at, tz)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">Registros guardados por no mínimo 5 anos (CFP 001/2009). Este histórico não pode ser editado.</p>
          </Card>
        </aside>
      </div>
    </>
  );
}

function Meta({ r }: { r: ClinicalRecordView }) {
  return (
    <p className="text-xs text-muted-light">
      {KIND_LABEL[r.kind]} · {r.recordDate.split('-').reverse().join('/')} · {r.source === 'ia' ? `rascunho da IA (${r.aiModel ?? 'IA'})` : 'escrito pelo profissional'}
      {r.themes.length ? ` · ${r.themes.join(', ')}` : ''}
    </p>
  );
}

function ListBlock({ title, items, tone }: { title: string; items: string[]; tone?: string }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className={`text-xs font-semibold ${tone ?? 'text-muted-light'}`}>{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ice">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function EvolutionView({ a }: { a: EvolutionAnalysis }) {
  const sections: [string, EvolutionAnalysis['temas_recorrentes']][] = [
    ['Temas recorrentes', a.temas_recorrentes],
    ['Mudanças relatadas', a.mudancas_relatadas],
    ['Objetivos trabalhados', a.objetivos_trabalhados],
    ['Dificuldades recorrentes', a.dificuldades_recorrentes],
    ['Evoluções percebidas', a.evolucoes_percebidas],
  ];
  return (
    <div className="space-y-3">
      {sections.map(([t, items]) =>
        items?.length ? (
          <div key={t}>
            <p className="text-xs font-semibold text-muted-light">{t}</p>
            <ul className="mt-1 space-y-1">
              {items.map((i, k) => (
                <li key={k} className="flex items-start gap-2 text-sm text-ice">
                  <span className={`mt-0.5 shrink-0 rounded border px-1.5 text-[10px] ${FONTE[i.fonte].cls}`}>{FONTE[i.fonte].label}</span>
                  <span>{i.texto}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      <ListBlock title="Pontos para investigar (hipóteses, não diagnóstico)" items={a.pontos_investigar} tone="text-violet-300" />
      {a.sugestoes_ferramentas?.length ? (
        <div>
          <p className="text-xs font-semibold text-gold">Sugestões de ferramentas (para sua avaliação)</p>
          <ul className="mt-1 space-y-1 text-sm text-ice">
            {a.sugestoes_ferramentas.map((s, i) => (
              <li key={i}>
                <strong>{s.ferramenta}</strong>
                {s.da_biblioteca ? <span className="ml-1 text-[10px] text-gold">biblioteca</span> : null} — {s.motivo}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {a.observacao_geral ? <p className="whitespace-pre-wrap text-sm text-muted-light">{a.observacao_geral}</p> : null}
    </div>
  );
}

function SessionView({ s }: { s: SessionSummary & { anotacoes_profissional?: string } }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-ice">{s.resumo}</p>
      <ListBlock title="Relato do paciente" items={s.relato_paciente} tone="text-sky-300" />
      <ListBlock title="Observações do profissional" items={s.observacoes_profissional} tone="text-emerald-300" />
      <ListBlock title="Hipóteses da IA (não são diagnóstico)" items={s.hipoteses_ia} tone="text-violet-300" />
      <ListBlock title="Sugestões de intervenção (para avaliação)" items={s.sugestoes_intervencao} tone="text-gold" />
      <ListBlock title="Pontos de atenção" items={s.pontos_atencao} tone="text-rose-300" />
      {s.anotacoes_profissional ? <p className="whitespace-pre-wrap text-sm text-muted-light">Anotações: {s.anotacoes_profissional}</p> : null}
    </div>
  );
}

function ApprovedCard({ r }: { r: ClinicalRecordView }) {
  return (
    <Card>
      <Meta r={r} />
      <div className="mt-3">
        {r.decryptError ? (
          <p className="text-sm text-rose-300">Não foi possível abrir este registro ({r.decryptError}).</p>
        ) : r.kind === 'nota' ? (
          <p className="whitespace-pre-wrap text-sm text-ice">{(r.content as NoteContent).texto}</p>
        ) : r.kind === 'registro_sessao' ? (
          <SessionView s={r.content as SessionSummary} />
        ) : (
          <EvolutionView a={r.content as EvolutionAnalysis} />
        )}
      </div>
    </Card>
  );
}

function DraftCard({ r, patientId }: { r: ClinicalRecordView; patientId: string }) {
  const discard = (
    <form action={actionDiscardRecord}>
      <input type="hidden" name="patient_id" value={patientId} />
      <input type="hidden" name="record_id" value={r.id} />
      <Button variant="ghost">Descartar</Button>
    </form>
  );
  if (r.decryptError || !r.content) return <Card><p className="text-sm text-rose-300">Rascunho ilegível.</p>{discard}</Card>;

  if (r.kind === 'registro_sessao') {
    const s = r.content as SessionSummary & { anotacoes_profissional?: string };
    const area = (name: keyof SessionSummary, label: string, rows = 3) => (
      <label className="block space-y-1">
        <span className={labelClass}>{label}</span>
        <textarea name={name} rows={rows} defaultValue={(s[name] as string[]).join('\n')} className={inputClass} />
      </label>
    );
    return (
      <Card className="border-gold/40">
        <Meta r={r} />
        <form action={actionApproveRecord} className="mt-3 space-y-3">
          <input type="hidden" name="patient_id" value={patientId} />
          <input type="hidden" name="record_id" value={r.id} />
          <input type="hidden" name="kind" value={r.kind} />
          <label className="block space-y-1">
            <span className={labelClass}>Resumo</span>
            <textarea name="resumo" rows={3} defaultValue={s.resumo} className={inputClass} />
          </label>
          {area('relato_paciente', 'Relato do paciente (uma linha por item)')}
          {area('observacoes_profissional', 'Observações do profissional')}
          {area('hipoteses_ia', 'Hipóteses da IA (não são diagnóstico)')}
          {area('sugestoes_intervencao', 'Sugestões de intervenção')}
          {area('pontos_atencao', 'Pontos de atenção', 2)}
          <label className="block space-y-1">
            <span className={labelClass}>Suas anotações</span>
            <textarea name="anotacoes_profissional" rows={2} defaultValue={s.anotacoes_profissional ?? ''} className={inputClass} />
          </label>
          <label className="block space-y-1">
            <span className={labelClass}>Temas (genéricos, separados por vírgula)</span>
            <input name="temas" defaultValue={s.temas.join(', ')} className={inputClass} />
          </label>
          <p className="text-xs text-muted">Revise e corrija o que for preciso. Só a versão aprovada entra no histórico.</p>
          <div className="flex gap-2">
            <Button>Aprovar registro</Button>
          </div>
        </form>
        <div className="mt-2">{discard}</div>
      </Card>
    );
  }

  return (
    <Card className="border-gold/40">
      <Meta r={r} />
      <div className="mt-3">{r.kind === 'analise_evolucao' ? <EvolutionView a={r.content as EvolutionAnalysis} /> : null}</div>
      <div className="mt-4 flex gap-2">
        <form action={actionApproveRecord}>
          <input type="hidden" name="patient_id" value={patientId} />
          <input type="hidden" name="record_id" value={r.id} />
          <input type="hidden" name="kind" value={r.kind} />
          <Button>Aprovar análise</Button>
        </form>
        {discard}
      </div>
    </Card>
  );
}
