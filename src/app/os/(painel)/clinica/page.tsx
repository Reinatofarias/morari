import type { Metadata } from 'next';
import { actionGenerateIdeas, actionIdeaStatus, actionSaveTool } from '@/app/os/clinical-actions';
import { ClinicalLock } from '@/components/os/ClinicalLock';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle, Tabs } from '@/components/os/ui';
import { aggregateThemes } from '@/lib/os/clinical';
import { isClinicalUnlocked } from '@/lib/os/clinical-gate';
import { osHref } from '@/lib/os/config';
import { getDb } from '@/lib/os/db';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Clínica e conteúdo' };
export const dynamic = 'force-dynamic';

const FORMAT_LABEL: Record<string, string> = { reels: 'Reels', carrossel: 'Carrossel', roteiro: 'Roteiro de vídeo', faq: 'Pergunta frequente', educativo: 'Educativo' };
const IDEA_STATUS: Record<string, string> = { ideia: 'Ideia', aprovada: 'Aprovada', publicada: 'Publicada', descartada: 'Descartada' };

type Tool = {
  id: string;
  name: string;
  category: string | null;
  approach: string | null;
  themes: string[];
  description: string | null;
  how_to: string | null;
  reference: string | null;
  active: boolean;
};

export default async function ClinicaPage({ searchParams }: { searchParams: Promise<{ aba?: string; ok?: string; erro?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const tab = sp.aba === 'conteudo' ? 'conteudo' : 'ferramentas';
  const db = getDb();

  const head = (
    <>
      <PageTitle title="Clínica e conteúdo" description="Biblioteca de ferramentas clínicas e ideias de conteúdo a partir de temas gerais, sem pacientes." />
      <Flash ok={sp.ok} erro={sp.erro} />
      <Tabs
        active={tab}
        items={[
          { key: 'ferramentas', label: 'Biblioteca de ferramentas', href: osHref(base, '/clinica') },
          { key: 'conteudo', label: 'Ideias de conteúdo', href: osHref(base, '/clinica?aba=conteudo') },
        ]}
      />
    </>
  );

  if (tab === 'ferramentas') {
    const { data, error } = await db.from('os_clinical_tools').select('*').order('active', { ascending: false }).order('name');
    if (error) return <>{head}<Empty>{error.code === '42P01' ? 'Rode o SQL da fase 4 (fase4-supabase.sql) no Supabase.' : error.message}</Empty></>;
    const tools = (data ?? []) as Tool[];
    return (
      <>
        {head}
        <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-3">
            {tools.length === 0 ? <Empty>Nenhuma ferramenta ainda. Cadastre técnicas, exercícios, escalas e materiais que você usa: a IA passa a sugerir a partir delas.</Empty> : null}
            {tools.map((t) => (
              <details key={t.id} className="group rounded-xl border border-surface-soft bg-surface os-shadow">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3">
                  <span>
                    <span className={`block text-sm font-semibold ${t.active ? 'text-ice' : 'text-muted line-through'}`}>{t.name}</span>
                    <span className="block text-xs text-muted-light">
                      {[t.category, t.approach, t.themes.join(', ')].filter(Boolean).join(' · ') || 'Sem categoria'}
                    </span>
                  </span>
                  <span className="text-xs text-muted group-open:hidden">Editar</span>
                </summary>
                <div className="border-t border-surface-soft p-5">
                  {t.description ? <p className="mb-3 whitespace-pre-wrap text-sm text-muted-light">{t.description}</p> : null}
                  <ToolForm tool={t} />
                </div>
              </details>
            ))}
          </div>
          <Card title="Nova ferramenta">
            <ToolForm />
          </Card>
        </div>
      </>
    );
  }

  // Conteúdo: temas agregados exigem o prontuário destravado (vêm de registros clínicos)
  const unlocked = await isClinicalUnlocked();
  let themes: { theme: string; patients: number }[] = [];
  let themeError: string | null = null;
  if (unlocked) {
    try {
      themes = await aggregateThemes();
    } catch (e) {
      themeError = (e as Error).message;
    }
  }
  const { data: ideas, error } = await db.from('os_content_ideas').select('*').neq('status', 'descartada').order('created_at', { ascending: false }).limit(60);
  if (error) return <>{head}<Empty>{error.code === '42P01' ? 'Rode o SQL da fase 4 (fase4-supabase.sql) no Supabase.' : error.message}</Empty></>;

  return (
    <>
      {head}
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <div className="space-y-5">
          {!unlocked ? (
            <ClinicalLock next="/clinica?aba=conteudo" />
          ) : (
            <Card title="Gerar ideias">
              <form action={actionGenerateIdeas} className="space-y-4">
                <div>
                  <p className={labelClass}>Temas frequentes no consultório</p>
                  {themeError ? <p className="mt-1 text-xs text-rose-300">{themeError}</p> : null}
                  {themes.length === 0 ? (
                    <p className="mt-1 text-xs text-muted-light">
                      Ainda não há temas suficientes. Só entram temas presentes em 3 ou mais pacientes que autorizaram uso anonimizado, para que nenhum tema aponte para uma pessoa.
                    </p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {themes.map((t) => (
                        <label key={t.theme} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-surface-soft px-2.5 py-1 text-xs text-ice has-[:checked]:border-gold has-[:checked]:text-gold">
                          <input type="checkbox" name="tema" value={t.theme} className="sr-only" />
                          {t.theme}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <label className="block space-y-1">
                  <span className={labelClass}>Outros temas (separados por vírgula)</span>
                  <input name="temas_extra" className={inputClass} placeholder="Ex.: autocobrança, sono" />
                </label>
                <label className="block space-y-1">
                  <span className={labelClass}>Público</span>
                  <input name="publico" className={inputClass} placeholder="Ex.: adultos de 25 a 40 anos" />
                </label>
                <p className="text-xs text-muted">A IA recebe só a lista de temas. Nenhuma fala, história ou dado de paciente sai do prontuário.</p>
                <Button className="w-full">Gerar ideias</Button>
              </form>
            </Card>
          )}
        </div>

        <div className="space-y-3">
          {(ideas ?? []).length === 0 ? <Empty>Nenhuma ideia ainda.</Empty> : null}
          {(ideas ?? []).map((i) => (
            <Card key={i.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-light">
                    {FORMAT_LABEL[i.format] ?? i.format} · {IDEA_STATUS[i.status] ?? i.status}
                    {i.themes?.length ? ` · ${i.themes.join(', ')}` : ''}
                  </p>
                  <h3 className="mt-1 text-sm font-semibold text-ice">{i.title}</h3>
                </div>
                <div className="flex gap-1">
                  {(['aprovada', 'publicada', 'descartada'] as const)
                    .filter((s) => s !== i.status)
                    .map((s) => (
                      <form key={s} action={actionIdeaStatus}>
                        <input type="hidden" name="id" value={i.id} />
                        <input type="hidden" name="status" value={s} />
                        <Button variant="ghost" className="h-8 text-xs">
                          {s === 'aprovada' ? 'Aprovar' : s === 'publicada' ? 'Marcar publicada' : 'Descartar'}
                        </Button>
                      </form>
                    ))}
                </div>
              </div>
              {i.body ? <p className="mt-3 whitespace-pre-wrap text-sm text-muted-light">{i.body}</p> : null}
            </Card>
          ))}
          <p className="text-xs text-muted">Revise tudo antes de publicar, conforme o Código de Ética do Psicólogo.</p>
        </div>
      </div>
    </>
  );
}

function ToolForm({ tool }: { tool?: Tool }) {
  return (
    <form action={actionSaveTool} className="space-y-3">
      {tool ? <input type="hidden" name="id" value={tool.id} /> : null}
      <label className="block space-y-1">
        <span className={labelClass}>Nome</span>
        <input name="name" defaultValue={tool?.name} required className={inputClass} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className={labelClass}>Categoria</span>
          <input name="category" defaultValue={tool?.category ?? ''} placeholder="Técnica, exercício, escala…" className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className={labelClass}>Abordagem</span>
          <input name="approach" defaultValue={tool?.approach ?? ''} placeholder="TCC, ACT…" className={inputClass} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className={labelClass}>Temas (separados por vírgula)</span>
        <input name="themes" defaultValue={tool?.themes.join(', ') ?? ''} className={inputClass} />
      </label>
      <label className="block space-y-1">
        <span className={labelClass}>Para que serve</span>
        <textarea name="description" rows={2} defaultValue={tool?.description ?? ''} className={inputClass} />
      </label>
      <label className="block space-y-1">
        <span className={labelClass}>Como aplicar</span>
        <textarea name="how_to" rows={3} defaultValue={tool?.how_to ?? ''} className={inputClass} />
      </label>
      <label className="block space-y-1">
        <span className={labelClass}>Referência ou link</span>
        <input name="reference" defaultValue={tool?.reference ?? ''} className={inputClass} />
      </label>
      {tool ? (
        <label className="flex items-center gap-2 text-sm text-muted-light">
          <select name="active" defaultValue={tool.active ? 'sim' : 'nao'} className={`${inputClass} w-auto`}>
            <option value="sim">Ativa</option>
            <option value="nao">Arquivada</option>
          </select>
        </label>
      ) : null}
      <Button className="w-full">{tool ? 'Salvar' : 'Adicionar à biblioteca'}</Button>
    </form>
  );
}
