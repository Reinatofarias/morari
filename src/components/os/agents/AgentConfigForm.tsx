import { actionSaveAgent } from '@/app/os/agent-actions';
import { Button, Card, inputClass, labelClass } from '@/components/os/ui';
import { AGENT_MODELS, AGENT_ROLE_HINT, AGENT_TOOLS, apiKeyFor, type Agent } from '@/lib/os/agents';
import { WEEKDAY_SHORT } from '@/lib/os/format';

/** Formulário principal do agente (aba Configurar). */
export function AgentConfigForm({ current }: { current: Agent }) {
  return (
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
  );
}
