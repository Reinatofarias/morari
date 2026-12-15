import type { Metadata } from 'next';
import Link from 'next/link';
import { Bot, CheckCircle2, CircleDashed, FlaskConical, KeyRound, MessageCircle } from 'lucide-react';
import { actionSaveAgent, actionSaveAssistantOptions, actionTestAgent } from '@/app/os/agent-actions';
import { Button, Card, Flash, inputClass, labelClass, PageTitle, Tabs } from '@/components/os/ui';
import { AGENT_MODELS, AGENT_ROLE_HINT, AGENT_TOOLS, apiKeyFor, isOpenAIConfigured, listAgents } from '@/lib/os/agents';
import { WEEKDAY_SHORT } from '@/lib/os/format';
import { osHref } from '@/lib/os/config';
import { getDb } from '@/lib/os/db';
import { ago } from '@/lib/os/format';
import { requireOsSession } from '@/lib/os/server';
import { isWhatsappConfigured, whatsappProvider } from '@/lib/os/whatsapp';

export const metadata: Metadata = { title: 'Agentes de IA' };

const OUTCOME: Record<string, string> = {
  respondeu: 'Respondeu',
  rascunho: 'Rascunho para aprovar',
  transferiu: 'Passou para a equipe',
  silencio: 'Sem resposta',
  erro: 'Erro',
};

function Status({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-surface-soft p-3">
      {ok ? <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 text-emerald-400" /> : <CircleDashed aria-hidden className="mt-0.5 h-4 w-4 text-muted" />}
      <div>
        <p className="text-sm font-medium text-ice">{label}</p>
        <p className="text-xs text-muted-light">{hint}</p>
      </div>
    </div>
  );
}

export default async function AgentesPage({
  searchParams,
}: {
  searchParams: Promise<{
    a?: string;
    ok?: string;
    erro?: string;
    teste?: string;
    resposta?: string;
    falhou?: string;
  }>;
}) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const agents = await listAgents();
  const openai = isOpenAIConfigured();
  const whatsapp = isWhatsappConfigured();

  if (!agents) {
    return (
      <>
        <PageTitle title="Agentes de IA" />
        <Card>
          <p className="text-sm text-muted-light">
            Falta preparar o banco para os agentes. Rode o arquivo <strong className="text-ice">agentes-supabase.sql</strong> no Supabase (SQL Editor) e
            recarregue esta página.
          </p>
        </Card>
      </>
    );
  }

  const current = agents.find((a) => a.slug === sp.a) ?? agents[0];
  const { data: runs } = await getDb()
    .from('os_agent_runs')
    .select('agent_slug, outcome, input_tokens, output_tokens, latency_ms, error, created_at, tools_used')
    .order('created_at', { ascending: false })
    .limit(15);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { data: month } = await getDb().from('os_agent_runs').select('input_tokens, output_tokens').gte('created_at', monthStart.toISOString());
  const { data: st } = await getDb().from('os_settings').select('*').eq('id', 1).single();
  const pro = {
    phone: (st?.matheus_whatsapp as string | null) ?? null,
    dailyAt: (st?.assistant_daily_summary_at as string | null) ?? null,
    alerts: st?.assistant_alerts !== false,
    transcribePatients: st?.transcribe_patient_audio === true,
  };
  const tokens = (month ?? []).reduce((acc, r) => acc + (r.input_tokens ?? 0) + (r.output_tokens ?? 0), 0);

  return (
    <>
      <PageTitle
        title="Agentes de IA"
        description="Quem atende no WhatsApp quando a equipe não está. Motor: API oficial da OpenAI."
        actions={
          <Link href={osHref(base, '/configuracoes')} className="text-sm text-muted-light hover:text-ice">
            ← Configurações
          </Link>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="mb-6 grid gap-3 md:grid-cols-3">
        <Status
          ok={openai}
          label={openai ? 'OpenAI conectada' : 'OpenAI ainda não conectada'}
          hint={openai ? 'A chave OPENAI_API_KEY está no servidor.' : 'Crie a chave em platform.openai.com → API keys e cole no Vercel como OPENAI_API_KEY.'}
        />
        <Status
          ok={whatsapp}
          label={whatsapp ? `WhatsApp conectado (${whatsappProvider() === 'evolution' ? 'Evolution' : 'Meta'})` : 'WhatsApp ainda não conectado'}
          hint={whatsapp ? 'As mensagens chegam em Conversas.' : 'Conecte em Configurações → WhatsApp.'}
        />
        <Status
          ok={agents.some((a) => a.enabled)}
          label={agents.some((a) => a.enabled) ? `${agents.filter((a) => a.enabled).length} agente(s) ligado(s)` : 'Nenhum agente ligado'}
          hint={`Uso no mês: ${tokens.toLocaleString('pt-BR')} tokens.`}
        />
      </div>

      <Tabs
        items={agents.map((a) => ({
          key: a.slug,
          label: `${a.name}${a.enabled ? ' · ligado' : ''}`,
          href: osHref(base, `/configuracoes/agentes?a=${a.slug}`),
        }))}
        active={current.slug}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <Card title={`Configurar ${current.name}`}>
          <form action={actionSaveAgent} className="space-y-6">
            <input type="hidden" name="slug" value={current.slug} />
            <p className="rounded-lg bg-surface-soft/50 px-3 py-2 text-sm text-muted-light">{AGENT_ROLE_HINT[current.role]}</p>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ice">
                <input type="checkbox" name="enabled" defaultChecked={current.enabled} className="h-4 w-4 accent-[var(--color-gold)]" />
                Agente ligado
              </label>
              {!apiKeyFor(current) ? (
                <span className="text-xs text-amber-300">Ele só começa a atender depois que a chave da OpenAI estiver no Vercel.</span>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="name">
                  Nome
                </label>
                <input id="name" name="name" defaultValue={current.name} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="model">
                  Modelo da OpenAI
                </label>
                <select id="model" name="model" defaultValue={AGENT_MODELS.some((m) => m.id === current.model) ? current.model : ''} className={inputClass}>
                  {AGENT_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value="">Outro (escreva ao lado)</option>
                </select>
                <input
                  name="model_custom"
                  aria-label="Outro modelo"
                  placeholder="ex.: gpt-6.2-sol"
                  defaultValue={AGENT_MODELS.some((m) => m.id === current.model) ? '' : current.model}
                  className={`${inputClass} mt-2`}
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className={labelClass}>Como responde</legend>
              {[
                ['assistido', 'Assistido', 'O agente escreve a resposta e você aprova na conversa (ou em Hoje) antes de enviar. Recomendado no começo.'],
                ['automatico', 'Automático', 'Responde na hora. Crises, pedidos de humano e assuntos fora do papel vêm sempre para a equipe.'],
              ].map(([v, l, h]) => (
                <label
                  key={v}
                  className="flex items-start gap-3 rounded-lg border border-surface-soft p-3 has-[:checked]:border-gold/60 has-[:checked]:bg-gold/5"
                >
                  <input type="radio" name="mode" value={v} defaultChecked={current.mode === v} className="mt-1 accent-[var(--color-gold)]" />
                  <span>
                    <span className="block text-sm font-medium text-ice">{l}</span>
                    <span className="block text-xs text-muted-light">{h}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            {current.role !== 'assistente' ? (
              <fieldset className="space-y-2">
                <legend className={labelClass}>Quem ele atende</legend>
                {[
                  ['serve_patients', 'Pacientes', current.serve_patients],
                  ['serve_leads', 'Leads (pessoas do CRM que ainda não são pacientes)', current.serve_leads],
                  ['serve_unknown', 'Contatos novos, ainda não identificados', current.serve_unknown],
                ].map(([n, l, v]) => (
                  <label key={n as string} className="flex items-center gap-2 text-sm text-ice">
                    <input type="checkbox" name={n as string} defaultChecked={v as boolean} className="h-4 w-4 accent-[var(--color-gold)]" />
                    {l as string}
                  </label>
                ))}
              </fieldset>
            ) : null}

            <div>
              <label className={labelClass} htmlFor="instructions">
                Jeito de atender (instruções)
              </label>
              <textarea id="instructions" name="instructions" rows={7} defaultValue={current.instructions} className={inputClass} />
            </div>

            <div>
              <label className={labelClass} htmlFor="knowledge">
                Informações do consultório que ele pode usar
              </label>
              <textarea
                id="knowledge"
                name="knowledge"
                rows={7}
                defaultValue={current.knowledge}
                placeholder="Valores, duração, online ou presencial, endereço, formas de pagamento, política de cancelamento, perguntas frequentes…"
                className={inputClass}
              />
              <p className="mt-1 text-xs text-muted-light">Nunca coloque aqui dados de pacientes. O agente não tem acesso a prontuário nem ao financeiro.</p>
            </div>

            <div>
              <label className={labelClass} htmlFor="examples">
                Exemplos de boas respostas
              </label>
              <textarea
                id="examples"
                name="examples"
                rows={6}
                defaultValue={current.examples ?? ''}
                placeholder={
                  'Cliente: Qual o valor da sessão?\nResposta ideal: A sessão individual custa R$ … e dura 50 minutos. Quer que eu veja um horário para você?'
                }
                className={inputClass}
              />
              <p className="mt-1 text-xs text-muted-light">Quando você corrige um rascunho antes de aprovar, a correção entra aqui sozinha.</p>
            </div>

            {current.role !== 'assistente' ? (
              <fieldset className="space-y-2">
                <legend className={labelClass}>O que ele pode fazer</legend>
                {AGENT_TOOLS.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-sm text-ice">
                    <input
                      type="checkbox"
                      name="tools"
                      value={t.id}
                      defaultChecked={current.tools.includes(t.id)}
                      className="h-4 w-4 accent-[var(--color-gold)]"
                    />
                    {t.label}
                  </label>
                ))}
              </fieldset>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className={labelClass} htmlFor="handoff_keywords">
                  Palavras que passam para a equipe (separadas por vírgula)
                </label>
                <input id="handoff_keywords" name="handoff_keywords" defaultValue={current.handoff_keywords.join(', ')} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="max_auto_replies">
                  Máximo de respostas seguidas
                </label>
                <input
                  id="max_auto_replies"
                  name="max_auto_replies"
                  type="number"
                  min={1}
                  max={50}
                  defaultValue={current.max_auto_replies}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="human_pause_hours">
                  Pausa quando a equipe responde (horas)
                </label>
                <input
                  id="human_pause_hours"
                  name="human_pause_hours"
                  type="number"
                  min={0}
                  max={168}
                  defaultValue={current.human_pause_hours}
                  className={inputClass}
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className={labelClass}>Quando ele atua</legend>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_SHORT.map((d, i) => (
                  <label
                    key={d}
                    className="flex cursor-pointer items-center gap-1.5 rounded-md border border-surface-soft px-2.5 py-1 text-sm text-ice has-[:checked]:border-gold/60 has-[:checked]:bg-gold/5"
                  >
                    <input
                      type="checkbox"
                      name="active_days"
                      value={i}
                      defaultChecked={(current.active_days ?? [0, 1, 2, 3, 4, 5, 6]).includes(i)}
                      className="sr-only"
                    />
                    {d}
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-light">
                das <input name="active_from" type="time" defaultValue={current.active_from ?? '00:00'} className={`${inputClass} w-32`} aria-label="Início" />
                às <input name="active_to" type="time" defaultValue={current.active_to ?? '23:59'} className={`${inputClass} w-32`} aria-label="Fim" />
              </div>
              <p className="text-xs text-muted-light">Fora desse horário, as mensagens ficam em Conversas para a equipe.</p>
            </fieldset>

            <details className="rounded-lg border border-surface-soft p-3">
              <summary className="cursor-pointer text-sm font-medium text-ice">Avançado: chave própria da OpenAI</summary>
              <p className="mt-2 text-xs text-muted-light">
                Por padrão, todos os agentes usam a OPENAI_API_KEY. Para separar custos, crie no Vercel outra variável começando com OPENAI_API_KEY (ex.:
                OPENAI_API_KEY_PROSPECCAO) e escreva o nome dela aqui.
              </p>
              <input
                name="api_key_env"
                defaultValue={current.api_key_env ?? ''}
                placeholder="OPENAI_API_KEY_PROSPECCAO"
                className={`${inputClass} mt-2 font-mono`}
              />
            </details>

            <div className="flex justify-end">
              <Button>Salvar agente</Button>
            </div>
          </form>
        </Card>

        <div className="space-y-5">
          {current.role === 'assistente' ? (
            <Card title="WhatsApp do profissional">
              <form action={actionSaveAssistantOptions} className="space-y-4">
                <p className="text-xs text-muted-light">
                  {pro.phone ? `Número pessoal cadastrado: ${pro.phone}.` : 'Cadastre o WhatsApp pessoal em Configurações → Secretária e agenda.'}
                </p>
                <div>
                  <label className={labelClass} htmlFor="daily_at">
                    Resumo do dia (agenda e pendências)
                  </label>
                  <input id="daily_at" name="daily_at" type="time" defaultValue={pro.dailyAt ?? ''} className={`${inputClass} w-36`} />
                  <p className="mt-1 text-xs text-muted-light">Deixe vazio para não receber. Chega em até 15 minutos depois do horário.</p>
                </div>
                <label className="flex items-start gap-2 text-sm text-ice">
                  <input type="checkbox" name="alerts" defaultChecked={pro.alerts} className="mt-0.5 h-4 w-4 accent-[var(--color-gold)]" />
                  <span>Avisos importantes no WhatsApp (crise, rascunho para aprovar, pedido de humano)</span>
                </label>
                <label className="flex items-start gap-2 text-sm text-ice">
                  <input
                    type="checkbox"
                    name="transcribe_patients"
                    defaultChecked={pro.transcribePatients}
                    className="mt-0.5 h-4 w-4 accent-[var(--color-gold)]"
                  />
                  <span>
                    Transcrever áudios de pacientes
                    <span className="block text-xs text-muted-light">
                      O áudio é enviado à OpenAI. Ligue só com consentimento informado no contrato. Áudios do profissional são sempre transcritos.
                    </span>
                  </span>
                </label>
                <Button variant="secondary">Salvar opções</Button>
              </form>
            </Card>
          ) : null}
          <Card title="Testar">
            <form action={actionTestAgent} className="space-y-3">
              <input type="hidden" name="slug" value={current.slug} />
              <label className={labelClass} htmlFor="sample">
                Mensagem de exemplo
              </label>
              <textarea
                id="sample"
                name="sample"
                rows={3}
                defaultValue={sp.teste ?? 'Oi, boa tarde! Queria saber como funcionam as sessões e o valor.'}
                className={inputClass}
              />
              <Button variant="secondary" disabled={!openai}>
                <FlaskConical aria-hidden className="h-4 w-4" /> Ver resposta
              </Button>
              {!openai ? <p className="text-xs text-muted-light">Disponível depois de conectar a OpenAI.</p> : null}
              {sp.resposta ? (
                <div className={`rounded-lg border p-3 text-sm ${sp.falhou ? 'border-rose-400/40 text-rose-200' : 'border-surface-soft text-ice'}`}>
                  <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-light">
                    <Bot aria-hidden className="h-3.5 w-3.5" /> {current.name} responderia:
                  </p>
                  <p className="whitespace-pre-wrap">{sp.resposta}</p>
                </div>
              ) : null}
              <p className="text-xs text-muted-light">O teste não envia nada pelo WhatsApp. Salve antes de testar mudanças.</p>
            </form>
          </Card>

          <Card title="Últimas atuações">
            {runs?.length ? (
              <ul className="space-y-2 text-sm">
                {runs.map((r, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 border-b border-surface-soft pb-2 last:border-0">
                    <span className="min-w-0">
                      <span className="block text-ice">{OUTCOME[r.outcome] ?? r.outcome}</span>
                      <span className="block truncate text-xs text-muted-light">
                        {agents.find((a) => a.slug === r.agent_slug)?.name ?? r.agent_slug}
                        {r.tools_used?.length ? ` · ${r.tools_used.join(', ')}` : ''}
                        {r.error ? ` · ${r.error}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-light">{ago(r.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-light">
                <MessageCircle aria-hidden className="h-4 w-4" /> Ainda não atendeu ninguém.
              </p>
            )}
          </Card>

          <Card title="Como ligar">
            <ol className="list-decimal space-y-1.5 pl-4 text-sm text-muted-light">
              <li>
                Em <span className="text-ice">platform.openai.com</span>, crie uma chave em <span className="text-ice">API keys</span> e coloque crédito em
                Billing.
              </li>
              <li>
                No Vercel (projeto do site), crie a variável <span className="font-mono text-ice">OPENAI_API_KEY</span> com a chave e faça um novo deploy.
              </li>
              <li>Preencha as informações do consultório, teste aqui ao lado e ligue o agente no modo assistido.</li>
              <li>Depois de alguns dias aprovando as respostas, passe para o automático.</li>
            </ol>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-light">
              <KeyRound aria-hidden className="h-3.5 w-3.5" /> A chave fica só no servidor e nunca aparece na tela.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
