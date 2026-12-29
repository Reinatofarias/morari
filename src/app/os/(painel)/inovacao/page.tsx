import type { Metadata } from 'next';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { actionCreateInnovation, actionUpdateInnovation } from '@/app/os/actions';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { innovationsList, type Innovation } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Inovação' };

const STATUS: { key: Innovation['status']; label: string; className: string }[] = [
  { key: 'recebido', label: 'Recebido', className: 'border-surface-soft bg-surface-soft/50 text-muted-light' },
  { key: 'em_analise', label: 'Em análise', className: 'border-sky-400/40 bg-sky-400/10 text-sky-200' },
  { key: 'em_teste', label: 'Em teste', className: 'border-violet-400/40 bg-violet-400/10 text-violet-200' },
  { key: 'aprovado', label: 'Aprovado', className: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200' },
  { key: 'reprovado', label: 'Reprovado', className: 'border-rose-400/40 bg-rose-400/10 text-rose-200' },
  { key: 'implementado', label: 'Implementado', className: 'border-gold/50 bg-gold/10 text-gold' },
];
const COMPLEXITY: Record<string, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };

function StatusPill({ status }: { status: Innovation['status'] }) {
  const s = STATUS.find((x) => x.key === status) ?? STATUS[0];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>;
}

function Field({ label, name, defaultValue, textarea, placeholder }: { label: string; name: string; defaultValue?: string | null; textarea?: boolean; placeholder?: string }) {
  return (
    <label className="block space-y-1">
      <span className={labelClass}>{label}</span>
      {textarea ? (
        <textarea name={name} rows={2} defaultValue={defaultValue ?? ''} placeholder={placeholder} className={inputClass} />
      ) : (
        <input name={name} defaultValue={defaultValue ?? ''} placeholder={placeholder} className={inputClass} />
      )}
    </label>
  );
}

function CommonFields({ item }: { item?: Innovation }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className={labelClass}>Nome da ferramenta ou ideia</span>
          <input name="name" required defaultValue={item?.name ?? ''} className={inputClass} />
        </label>
        <Field label="Categoria" name="category" defaultValue={item?.category} placeholder="CRM, IA, financeiro, agenda…" />
        <Field label="Link" name="link" defaultValue={item?.link} placeholder="https://" />
        <Field label="Custo estimado" name="estimated_cost" defaultValue={item?.estimated_cost} placeholder="Ex.: R$ 99/mês" />
        <label className="block space-y-1">
          <span className={labelClass}>Complexidade de implementação</span>
          <select name="complexity" defaultValue={item?.complexity ?? ''} className={inputClass}>
            <option value="">Não avaliada</option>
            <option value="baixa">Baixa</option>
            <option value="media">Média</option>
            <option value="alta">Alta</option>
          </select>
        </label>
        <Field label="Encaminhado por" name="submitted_by" defaultValue={item?.submitted_by} placeholder="Nome de quem encaminhou" />
      </div>
      <Field label="Descrição" name="description" defaultValue={item?.description} textarea />
      <Field label="Problema que resolve" name="problem" defaultValue={item?.problem} textarea />
      <Field label="Possibilidades de integração" name="integrations" defaultValue={item?.integrations} textarea />
    </>
  );
}

export default async function InovacaoPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; aba?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const items = await innovationsList();

  if (items === null) {
    return (
      <>
        <PageTitle title="Central de Inteligência e Inovação" />
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-5 text-sm text-amber-100">
          Falta preparar o banco: rode <code className="rounded bg-background/60 px-1">supabase/migrations/20261214180000_os_innovation.sql</code> no SQL Editor do Supabase e recarregue.
        </div>
      </>
    );
  }

  const tab = STATUS.some((s) => s.key === sp.aba) ? (sp.aba as Innovation['status']) : 'todos';
  const list = tab === 'todos' ? items : items.filter((i) => i.status === tab);
  const count = (k: string) => items.filter((i) => i.status === k).length;

  return (
    <>
      <PageTitle
        title="Central de Inteligência e Inovação"
        description="Ferramentas, propostas e ideias encaminhadas para análise, com parecer e decisão."
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      <nav aria-label="Filtrar por status" className="mb-5 flex flex-wrap gap-2">
        {[{ key: 'todos', label: 'Todos', n: items.length }, ...STATUS.map((s) => ({ key: s.key, label: s.label, n: count(s.key) }))].map((t) => (
          <Link
            key={t.key}
            href={osHref(base, t.key === 'todos' ? '/inovacao' : `/inovacao?aba=${t.key}`)}
            aria-current={tab === t.key ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === t.key ? 'border-gold bg-gold/10 text-ice' : 'border-surface-soft text-muted-light hover:text-ice'
            }`}
          >
            {t.label}
            <span className="font-mono text-xs tabular-nums text-muted">{t.n}</span>
          </Link>
        ))}
      </nav>

      <div className="grid gap-5 *:min-w-0 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {list.length === 0 ? (
            <Empty>Nada aqui ainda.</Empty>
          ) : (
            list.map((i) => (
              <details key={i.id} className="group rounded-xl border border-surface-soft bg-surface os-shadow">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ice">{i.name}</span>
                    <span className="block truncate text-xs text-muted-light">
                      {[i.category, i.complexity ? `complexidade ${COMPLEXITY[i.complexity].toLowerCase()}` : null, i.estimated_cost, i.submitted_by ? `por ${i.submitted_by}` : null]
                        .filter(Boolean)
                        .join(' · ') || 'Sem detalhes'}
                    </span>
                  </span>
                  {i.link ? (
                    <a href={i.link} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs text-gold hover:underline">
                      Abrir <ExternalLink aria-hidden className="h-3 w-3" />
                    </a>
                  ) : null}
                  <StatusPill status={i.status} />
                </summary>
                <form action={actionUpdateInnovation} className="space-y-3 border-t border-surface-soft px-5 py-4">
                  <input type="hidden" name="id" value={i.id} />
                  <CommonFields item={i} />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block space-y-1">
                      <span className={labelClass}>Status da avaliação</span>
                      <select name="status" defaultValue={i.status} className={inputClass}>
                        {STATUS.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <Field label="Parecer técnico" name="technical_opinion" defaultValue={i.technical_opinion} textarea />
                  <Field label="Decisão final" name="final_decision" defaultValue={i.final_decision} textarea />
                  <div className="flex justify-end">
                    <Button>Salvar</Button>
                  </div>
                </form>
              </details>
            ))
          )}
        </div>

        <Card title="Registrar ferramenta ou ideia">
          <form action={actionCreateInnovation} className="space-y-3">
            <CommonFields />
            <Button className="w-full">Registrar</Button>
            <p className="text-xs text-muted">Entra como &quot;Recebido&quot;. Não registre dados de pacientes aqui.</p>
          </form>
        </Card>
      </div>
    </>
  );
}
