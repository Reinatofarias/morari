import type { Metadata } from 'next';
import Link from 'next/link';
import { Bot, CheckCircle2, CircleDashed, FlaskConical, History, KeyRound, MessageCircle, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import {
  actionBuilderApply,
  actionBuilderReset,
  actionBuilderSend,
  actionCancelFollowup,
  actionRestoreVersion,
  actionSaveAssistantOptions,
  actionSaveFollowup,
  actionTestAgent,
} from '@/app/os/agent-actions';
import { AgentConfigForm } from '@/components/os/agents/AgentConfigForm';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle, PeriodBar, Stat, Tabs } from '@/components/os/ui';
import { isOpenAIConfigured, listAgents, type Agent } from '@/lib/os/agents';
import { osHref } from '@/lib/os/config';
import { getDb, loadSettings } from '@/lib/os/db';
import { ago } from '@/lib/os/format';
import { resolvePeriod } from '@/lib/os/period';
import { requireOsSession } from '@/lib/os/server';
import { formatDateLong, timeInZone } from '@/lib/os/time';
import { isWhatsappConfigured, whatsappProvider } from '@/lib/os/whatsapp';

export const metadata: Metadata = { title: 'Agentes de IA' };

const OUTCOME: Record<string, string> = {
  respondeu: 'Respondeu',
  rascunho: 'Rascunho para aprovar',
  transferiu: 'Passou para a equipe',
  silencio: 'Sem resposta',
  erro: 'Erro',
};

const VIEWS = [
  { key: 'configurar', label: 'Configurar' },
  { key: 'criador', label: 'Criador' },
  { key: 'teste', label: 'Teste' },
  { key: 'followup', label: 'Follow-up' },
  { key: 'rotinas', label: 'Rotinas' },
  { key: 'analise', label: 'Análise' },
  { key: 'versoes', label: 'Versões' },
] as const;
type View = (typeof VIEWS)[number]['key'];

const FU_STATUS: Record<string, string> = {
  agendado: 'Agendada',
  enviado: 'Enviada',
  rascunho: 'Rascunho para aprovar',
  cancelado: 'Cancelada',
  falhou: 'Falhou',
};
const FU_RESULT: Record<string, string> = {
  respondeu: 'a pessoa respondeu',
  equipe_assumiu: 'a equipe assumiu a conversa',
  conversa_arquivada: 'conversa arquivada',
  agente_desligado: 'agente desligado',
  substituido: 'reagendada pelo agente',
  cancelado_pela_equipe: 'cancelada pela equipe',
};
const SOURCE: Record<string, string> = { manual: 'Editado à mão', criador: 'Criador', restaurado: 'Restaurado' };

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

function SubNav({ base, slug, view }: { base: '' | '/os'; slug: string; view: View }) {
  return (
    <nav aria-label="Seções do agente" className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-surface-soft bg-surface p-1 os-shadow">
      {VIEWS.map((v) => (
        <Link
          key={v.key}
          href={osHref(base, `/configuracoes/agentes?a=${slug}${v.key === 'configurar' ? '' : `&v=${v.key}`}`)}
          aria-current={v.key === view ? 'page' : undefined}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            v.key === view ? 'bg-gold text-background' : 'text-muted-light hover:bg-surface-soft/60 hover:text-ice'
          }`}
        >
          {v.label}
        </Link>
      ))}
    </nav>
  );
}

type Search = {
  a?: string;
  v?: string;
  ok?: string;
  erro?: string;
  teste?: string;
  resposta?: string;
  falhou?: string;
  p?: string;
  de?: string;
  ate?: string;
};

export default async function AgentesPage({ searchParams }: { searchParams: Promise<Search> }) {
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
  const view: View = VIEWS.some((v) => v.key === sp.v) ? (sp.v as View) : 'configurar';
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { data: month } = await getDb().from('os_agent_runs').select('input_tokens, output_tokens').gte('created_at', monthStart.toISOString());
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
          href: osHref(base, `/configuracoes/agentes?a=${a.slug}${view === 'configurar' ? '' : `&v=${view}`}`),
        }))}
        active={current.slug}
      />
      <SubNav base={base} slug={current.slug} view={view} />

      {view === 'configurar' ? <ConfigView current={current} /> : null}
      {view === 'criador' ? <CriadorView current={current} openai={openai} /> : null}
      {view === 'teste' ? <TesteView current={current} agents={agents} openai={openai} sp={sp} /> : null}
      {view === 'followup' ? <FollowupView base={base} current={current} /> : null}
      {view === 'rotinas' ? <RotinasView current={current} agents={agents} /> : null}
      {view === 'analise' ? <AnaliseView base={base} current={current} sp={sp} /> : null}
      {view === 'versoes' ? <VersoesView current={current} /> : null}
    </>
  );
}

async function ConfigView({ current }: { current: Agent }) {
  const { data: st } = await getDb().from('os_settings').select('*').eq('id', 1).single();
  const pro = {
    phone: (st?.matheus_whatsapp as string | null) ?? null,
    dailyAt: (st?.assistant_daily_summary_at as string | null) ?? null,
    alerts: st?.assistant_alerts !== false,
    transcribePatients: st?.transcribe_patient_audio === true,
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <AgentConfigForm current={current} />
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
  );
}

async function CriadorView({ current, openai }: { current: Agent; openai: boolean }) {
  const { data: rows, error } = await getDb()
    .from('os_agent_builder')
    .select('role, content, draft_instructions, created_at')
    .eq('agent_slug', current.slug)
    .order('created_at')
    .limit(60);
  const draft = [...(rows ?? [])].reverse().find((r) => r.draft_instructions)?.draft_instructions ?? null;
  const changed = Boolean(draft && draft.trim() !== current.instructions.trim());
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
      <Card title="Ajuste o agente conversando">
        {error ? (
          <p className="text-sm text-muted-light">
            Rode o <strong className="text-ice">crm-v2-supabase.sql</strong> no Supabase para liberar o Criador.
          </p>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-light">
              Diga em palavras simples o que quer mudar (por exemplo: &ldquo;seja mais acolhedora e sempre pergunte o melhor período do dia&rdquo;). O
              Criador reescreve as instruções e você decide se aplica.
            </p>
            <div className="max-h-[460px] space-y-3 overflow-y-auto rounded-lg border border-surface-soft bg-background/30 p-3">
              {rows?.length ? (
                rows.map((r, i) => (
                  <div key={i} className={`flex ${r.role === 'usuario' ? 'justify-end' : 'justify-start'}`}>
                    <p
                      className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${
                        r.role === 'usuario' ? 'bg-gold/15 text-ice' : 'border border-surface-soft bg-surface text-ice'
                      }`}
                    >
                      {r.content}
                    </p>
                  </div>
                ))
              ) : (
                <p className="flex items-center gap-2 py-6 text-sm text-muted-light">
                  <Sparkles aria-hidden className="h-4 w-4 text-gold" /> Comece dizendo como você quer que o {current.name} atenda.
                </p>
              )}
            </div>
            <form action={actionBuilderSend} className="flex items-end gap-2">
              <input type="hidden" name="slug" value={current.slug} />
              <label className="sr-only" htmlFor="builder-text">
                Mensagem para o Criador
              </label>
              <textarea id="builder-text" name="text" rows={2} required placeholder="O que você quer mudar?" className={`${inputClass} flex-1`} disabled={!openai} />
              <Button disabled={!openai}>
                <Send aria-hidden className="h-4 w-4" /> Enviar
              </Button>
            </form>
            {!openai ? <p className="text-xs text-muted-light">Disponível depois de conectar a OpenAI.</p> : null}
            {rows?.length ? (
              <form action={actionBuilderReset}>
                <input type="hidden" name="slug" value={current.slug} />
                <button className="text-xs text-muted-light hover:text-ice">Recomeçar conversa</button>
              </form>
            ) : null}
          </div>
        )}
      </Card>
      <Card title={changed ? 'Nova versão proposta' : 'Instruções atuais'}>
        <pre className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-background/40 p-3 font-sans text-sm text-ice">
          {(changed ? draft : current.instructions) || '(vazio)'}
        </pre>
        {changed ? (
          <form action={actionBuilderApply} className="mt-3 flex items-center justify-between gap-3">
            <input type="hidden" name="slug" value={current.slug} />
            <p className="text-xs text-muted-light">A versão atual fica guardada em Versões.</p>
            <Button>Aplicar ao agente</Button>
          </form>
        ) : (
          <p className="mt-3 text-xs text-muted-light">Quando o Criador propuser mudanças, elas aparecem aqui para você aplicar.</p>
        )}
      </Card>
    </div>
  );
}

async function TesteView({ current, agents, openai, sp }: { current: Agent; agents: Agent[]; openai: boolean; sp: Search }) {
  const { data: runs } = await getDb()
    .from('os_agent_runs')
    .select('agent_slug, outcome, error, created_at, tools_used')
    .eq('agent_slug', current.slug)
    .order('created_at', { ascending: false })
    .limit(15);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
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
      <Card title={`Últimas atuações de ${current.name}`}>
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
    </div>
  );
}

async function FollowupView({ base, current }: { base: '' | '/os'; current: Agent }) {
  const db = getDb();
  const settings = await loadSettings(db);
  const tz = settings.timezone;
  const { data: fus, error } = await db
    .from('os_followups')
    .select('id, due_at, step, origin, status, reason, result, done_at, conversation_id, os_conversations(display_name, external_id)')
    .eq('agent_slug', current.slug)
    .order('due_at', { ascending: false })
    .limit(60);
  const pending = (fus ?? []).filter((f) => f.status === 'agendado').sort((a, b) => a.due_at.localeCompare(b.due_at));
  const done = (fus ?? []).filter((f) => f.status !== 'agendado').slice(0, 25);
  const who = (f: (typeof done)[number]) => {
    const c = (Array.isArray(f.os_conversations) ? f.os_conversations[0] : f.os_conversations) as { display_name: string | null; external_id: string } | null;
    return c?.display_name ?? c?.external_id ?? 'Contato';
  };
  const when = (iso: string) => `${formatDateLong(new Date(iso), tz)}, ${timeInZone(new Date(iso), tz)}`;
  if (current.role === 'assistente') {
    return (
      <Card>
        <p className="text-sm text-muted-light">O Assistente conversa só com o profissional, então não faz retomadas. Configure o follow-up nos outros agentes.</p>
      </Card>
    );
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <Card title="Como ele retoma conversas paradas">
        {error ? (
          <p className="text-sm text-muted-light">
            Rode o <strong className="text-ice">crm-v2-supabase.sql</strong> no Supabase para liberar o follow-up.
          </p>
        ) : (
          <form action={actionSaveFollowup} className="space-y-5">
            <input type="hidden" name="slug" value={current.slug} />
            <label className="flex items-start gap-2 text-sm text-ice">
              <input type="checkbox" name="followup_enabled" defaultChecked={current.followup_enabled === true} className="mt-0.5 h-4 w-4 accent-[var(--color-gold)]" />
              <span>
                Retomar quando a pessoa parar de responder
                <span className="block text-xs text-muted-light">Só em conversas que este agente atendeu. Para na hora em que a pessoa responde.</span>
              </span>
            </label>
            <div>
              <label className={labelClass} htmlFor="followup_hours">
                Intervalos (horas depois da última mensagem, separados por vírgula)
              </label>
              <input id="followup_hours" name="followup_hours" defaultValue={(current.followup_hours ?? [24, 72, 168]).join(', ')} className={inputClass} />
              <p className="mt-1 text-xs text-muted-light">Padrão: 24, 72, 168 (1 dia, 3 dias e 1 semana). No máximo 6 retomadas.</p>
            </div>
            <label className="flex items-start gap-2 text-sm text-ice">
              <input type="checkbox" name="followup_dynamic" defaultChecked={current.followup_dynamic === true} className="mt-0.5 h-4 w-4 accent-[var(--color-gold)]" />
              <span>
                Follow-up dinâmico
                <span className="block text-xs text-muted-light">
                  Quando a pessoa diz &ldquo;me chama semana que vem&rdquo; ou &ldquo;amanhã te falo&rdquo;, o agente agenda a retomada para esse momento.
                </span>
              </span>
            </label>
            <div>
              <label className={labelClass} htmlFor="followup_guidance">
                Orientação para as retomadas
              </label>
              <textarea
                id="followup_guidance"
                name="followup_guidance"
                rows={4}
                defaultValue={current.followup_guidance ?? ''}
                placeholder="Ex.: retome com leveza, lembre que há horários na próxima semana e nunca insista mais de uma vez no mesmo dia."
                className={inputClass}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-light">
              Só envia das
              <input name="followup_from" type="time" defaultValue={current.followup_from ?? '09:00'} className={`${inputClass} w-32`} aria-label="Início" />
              às
              <input name="followup_to" type="time" defaultValue={current.followup_to ?? '19:00'} className={`${inputClass} w-32`} aria-label="Fim" />
            </div>
            <p className="text-xs text-muted-light">
              No modo assistido, cada retomada vira um rascunho para aprovar em Hoje. No WhatsApp oficial da Meta, mensagem livre só sai até 24h depois da
              última mensagem da pessoa.
            </p>
            <div className="flex justify-end">
              <Button>Salvar follow-up</Button>
            </div>
          </form>
        )}
      </Card>
      <div className="space-y-5">
        <Card title={`Agendadas (${pending.length})`}>
          {pending.length ? (
            <ul className="space-y-2 text-sm">
              {pending.map((f) => (
                <li key={f.id} className="flex items-start justify-between gap-3 border-b border-surface-soft pb-2 last:border-0">
                  <span className="min-w-0">
                    <Link href={osHref(base, `/conversas?c=${f.conversation_id}`)} className="block truncate text-ice hover:text-gold">
                      {who(f)}
                    </Link>
                    <span className="block text-xs text-muted-light first-cap">
                      {when(f.due_at)} · {f.origin === 'agente' ? `pedido na conversa${f.reason ? `: ${f.reason}` : ''}` : `retomada ${f.step + 1}`}
                    </span>
                  </span>
                  <form action={actionCancelFollowup}>
                    <input type="hidden" name="slug" value={current.slug} />
                    <input type="hidden" name="id" value={f.id} />
                    <button aria-label="Cancelar retomada" className="rounded-md p-1 text-muted-light hover:bg-surface-soft hover:text-ice">
                      <X aria-hidden className="h-4 w-4" />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nenhuma retomada agendada.</Empty>
          )}
        </Card>
        <Card title="Histórico">
          {done.length ? (
            <ul className="space-y-2 text-sm">
              {done.map((f) => (
                <li key={f.id} className="flex items-start justify-between gap-3 border-b border-surface-soft pb-2 last:border-0">
                  <span className="min-w-0">
                    <span className="block truncate text-ice">{who(f)}</span>
                    <span className="block truncate text-xs text-muted-light">
                      {FU_STATUS[f.status] ?? f.status}
                      {f.status === 'cancelado' && f.result ? ` · ${FU_RESULT[f.result] ?? f.result}` : ''}
                      {f.status === 'falhou' && f.result ? ` · ${f.result}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-light">{ago(f.done_at ?? f.due_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Ainda não houve retomadas.</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}

async function RotinasView({ current, agents }: { current: Agent; agents: Agent[] }) {
  const { data: st } = await getDb().from('os_settings').select('*').eq('id', 1).single();
  const anyOn = agents.some((a) => a.enabled);
  const rows: { name: string; when: string; on: boolean; detail: string }[] = [
    {
      name: 'Responder mensagens',
      when: 'A cada mensagem recebida',
      on: current.enabled,
      detail: `${current.name} responde ${current.mode === 'automatico' ? 'na hora' : 'como rascunho para aprovar'}, no horário de atuação.`,
    },
    {
      name: 'Retomar conversas paradas',
      when: `Verificado a cada 15 min, enviado das ${current.followup_from ?? '09:00'} às ${current.followup_to ?? '19:00'}`,
      on: current.enabled && current.followup_enabled === true,
      detail: `Intervalos: ${(current.followup_hours ?? [24, 72, 168]).join(', ')} h${current.followup_dynamic ? ' · dinâmico ligado' : ''}.`,
    },
    {
      name: 'Lembretes de sessão',
      when: 'A cada 15 min',
      on: st?.secretary_mode !== 'desligado',
      detail: 'Mensagem de lembrete antes de cada sessão, conforme Configurações → Secretária.',
    },
    {
      name: 'Resumo do dia no WhatsApp',
      when: st?.assistant_daily_summary_at ? `Todo dia às ${st.assistant_daily_summary_at}` : 'Desligado',
      on: Boolean(st?.assistant_daily_summary_at),
      detail: 'Agenda e pendências do dia no WhatsApp pessoal do profissional.',
    },
    {
      name: 'Avisos importantes',
      when: 'Na hora',
      on: st?.assistant_alerts !== false,
      detail: 'Crise, rascunho para aprovar e pedido de humano chegam no WhatsApp pessoal.',
    },
    {
      name: 'Pausa quando a equipe responde',
      when: 'Na hora',
      on: anyOn,
      detail: `O agente para por ${current.human_pause_hours} h quando alguém da equipe escreve na conversa.`,
    },
  ];
  return (
    <Card title="Rotinas automáticas">
      <ul className="divide-y divide-surface-soft">
        {rows.map((r) => (
          <li key={r.name} className="flex items-start gap-3 py-3">
            {r.on ? <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <CircleDashed aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ice">{r.name}</p>
              <p className="text-xs text-muted-light">{r.detail}</p>
            </div>
            <span className="shrink-0 text-right text-xs text-muted-light">{r.when}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-light">Tudo roda no servidor a cada 15 minutos. Para mudar, use as abas Configurar e Follow-up ou Configurações.</p>
    </Card>
  );
}

async function AnaliseView({ base, current, sp }: { base: '' | '/os'; current: Agent; sp: Search }) {
  const db = getDb();
  const settings = await loadSettings(db);
  const period = resolvePeriod(sp, settings.timezone);
  const { data: runs } = await db
    .from('os_agent_runs')
    .select('outcome, input_tokens, output_tokens, latency_ms, tools_used, error, created_at, conversation_id')
    .eq('agent_slug', current.slug)
    .gte('created_at', period.from.toISOString())
    .lt('created_at', period.to.toISOString())
    .order('created_at', { ascending: false })
    .limit(2000);
  const { data: fus } = await db
    .from('os_followups')
    .select('status, result')
    .eq('agent_slug', current.slug)
    .gte('created_at', period.from.toISOString())
    .lt('created_at', period.to.toISOString())
    .limit(2000);
  const all = runs ?? [];
  const count = (o: string) => all.filter((r) => r.outcome === o).length;
  const convs = new Set(all.map((r) => r.conversation_id).filter(Boolean)).size;
  const tok = all.reduce((a, r) => a + (r.input_tokens ?? 0) + (r.output_tokens ?? 0), 0);
  const lat = all.filter((r) => r.latency_ms != null);
  const avgMs = lat.length ? Math.round(lat.reduce((a, r) => a + (r.latency_ms ?? 0), 0) / lat.length) : null;
  const handled = count('respondeu') + count('rascunho');
  const total = all.length;
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : '—');
  const tools = new Map<string, number>();
  for (const r of all) for (const t of r.tools_used ?? []) tools.set(t, (tools.get(t) ?? 0) + 1);
  const f = fus ?? [];
  const fuSent = f.filter((x) => x.status === 'enviado' || x.status === 'rascunho').length;
  const fuReplied = f.filter((x) => x.result === 'respondeu').length;
  return (
    <>
      <PeriodBar
        period={period}
        href={(q) => osHref(base, `/configuracoes/agentes?${new URLSearchParams({ a: current.slug, v: 'analise', ...q }).toString()}`)}
        hidden={{ a: current.slug, v: 'analise' }}
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Atuações" value={total} hint={`${convs} conversa(s) · ${period.label}`} />
        <Stat label="Respondeu sozinho" value={pct(handled)} hint={`${handled} de ${total}`} tone="gold" />
        <Stat label="Passou para a equipe" value={pct(count('transferiu'))} hint={`${count('transferiu')} vez(es)`} />
        <Stat label="Erros" value={count('erro')} tone={count('erro') ? 'alert' : 'default'} hint={avgMs ? `Tempo médio ${(avgMs / 1000).toFixed(1)} s` : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Resultado das atuações">
          <ul className="space-y-2 text-sm">
            {Object.entries(OUTCOME).map(([k, l]) => (
              <li key={k} className="flex items-center justify-between">
                <span className="text-muted-light">{l}</span>
                <span className="tabular-nums text-ice">{count(k)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between border-t border-surface-soft pt-2">
              <span className="text-muted-light">Tokens usados</span>
              <span className="tabular-nums text-ice">{tok.toLocaleString('pt-BR')}</span>
            </li>
          </ul>
        </Card>
        <Card title="Ferramentas usadas">
          {tools.size ? (
            <ul className="space-y-2 text-sm">
              {[...tools.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([t, n]) => (
                  <li key={t} className="flex items-center justify-between">
                    <span className="text-muted-light">{t.replace(/_/g, ' ')}</span>
                    <span className="tabular-nums text-ice">{n}</span>
                  </li>
                ))}
            </ul>
          ) : (
            <Empty>Nenhuma ferramenta usada no período.</Empty>
          )}
        </Card>
        <Card title="Follow-up">
          <ul className="space-y-2 text-sm">
            <li className="flex items-center justify-between">
              <span className="text-muted-light">Retomadas enviadas ou em rascunho</span>
              <span className="tabular-nums text-ice">{fuSent}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="text-muted-light">Pessoa respondeu antes da retomada</span>
              <span className="tabular-nums text-ice">{fuReplied}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="text-muted-light">Falharam</span>
              <span className="tabular-nums text-ice">{f.filter((x) => x.status === 'falhou').length}</span>
            </li>
          </ul>
        </Card>
      </div>
      {all.some((r) => r.error) ? (
        <Card title="Últimos erros" className="mt-5">
          <ul className="space-y-2 text-sm">
            {all
              .filter((r) => r.error)
              .slice(0, 8)
              .map((r, i) => (
                <li key={i} className="flex items-start justify-between gap-3">
                  <span className="min-w-0 truncate text-rose-200">{r.error}</span>
                  <span className="shrink-0 text-xs text-muted-light">{ago(r.created_at)}</span>
                </li>
              ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

async function VersoesView({ current }: { current: Agent }) {
  const db = getDb();
  const settings = await loadSettings(db);
  const tz = settings.timezone;
  const { data: versions, error } = await db
    .from('os_agent_versions')
    .select('id, instructions, knowledge, source, note, created_at')
    .eq('agent_slug', current.slug)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) {
    return (
      <Card>
        <p className="text-sm text-muted-light">
          Rode o <strong className="text-ice">crm-v2-supabase.sql</strong> no Supabase para guardar o histórico de versões.
        </p>
      </Card>
    );
  }
  return (
    <Card title="Histórico das instruções">
      {versions?.length ? (
        <ul className="space-y-3">
          {versions.map((v, i) => (
            <li key={v.id} className="rounded-lg border border-surface-soft p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm text-ice">
                  <History aria-hidden className="h-4 w-4 text-muted-light" />
                  <span className="first-cap">
                    {formatDateLong(new Date(v.created_at), tz)}, {timeInZone(new Date(v.created_at), tz)}
                  </span>
                  <span className="rounded-full bg-surface-soft px-2 py-0.5 text-xs text-muted-light">{SOURCE[v.source] ?? v.source}</span>
                  {i === 0 && v.instructions.trim() === current.instructions.trim() ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">Em uso</span>
                  ) : null}
                </p>
                {v.instructions.trim() !== current.instructions.trim() || v.knowledge.trim() !== current.knowledge.trim() ? (
                  <form action={actionRestoreVersion}>
                    <input type="hidden" name="slug" value={current.slug} />
                    <input type="hidden" name="id" value={v.id} />
                    <Button variant="secondary">
                      <RotateCcw aria-hidden className="h-4 w-4" /> Restaurar
                    </Button>
                  </form>
                ) : null}
              </div>
              {v.note ? <p className="mt-1 text-xs text-muted-light">{v.note}</p> : null}
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-muted-light hover:text-ice">Ver instruções</summary>
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-background/40 p-3 font-sans text-sm text-ice">{v.instructions}</pre>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>
          <Bot aria-hidden className="mx-auto mb-2 h-5 w-5" />
          As versões aparecem aqui a cada vez que você salvar mudanças nas instruções ou aplicar o Criador.
        </Empty>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-light">
        <KeyRound aria-hidden className="h-3.5 w-3.5" /> Restaurar não apaga nada: a versão atual também fica guardada.
      </p>
    </Card>
  );
}
