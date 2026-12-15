import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { AtSign, Briefcase, CheckCircle2, CircleDashed, Webhook } from 'lucide-react';
import { actionConnectInstagram, actionDeleteIgRule, actionDisconnectInstagram, actionSaveIgRule } from '@/app/os/integration-actions';
import { Button, Card, Flash, inputClass, labelClass, PageTitle } from '@/components/os/ui';
import { getDb } from '@/lib/os/db';
import { ago } from '@/lib/os/format';
import { instagramStatus, type IgRule } from '@/lib/os/instagram';
import { leadsWebhookToken } from '@/lib/os/leads-inbound';
import { requireOsSession } from '@/lib/os/server';

export const metadata: Metadata = { title: 'Instagram e integrações' };

function Status({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-surface-soft p-3">
      {ok ? <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 text-emerald-400" /> : <CircleDashed aria-hidden className="mt-0.5 h-4 w-4 text-muted" />}
      <div className="min-w-0">
        <p className="text-sm font-medium text-ice">{label}</p>
        <p className="break-words text-xs text-muted-light">{hint}</p>
      </div>
    </div>
  );
}

function Copy({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className={labelClass}>{label}</p>
      <input readOnly value={value} className={`${inputClass} mt-1 font-mono text-xs`} />
    </div>
  );
}

async function publicBase() {
  const env = process.env.OS_PUBLIC_URL?.trim();
  if (env) return env.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  return `${h.get('x-forwarded-proto') ?? 'https'}://${host}`;
}

function RuleForm({ rule }: { rule?: IgRule }) {
  return (
    <form action={actionSaveIgRule} className="space-y-3">
      {rule ? <input type="hidden" name="id" value={rule.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={labelClass}>Nome da regra</span>
          <input name="name" defaultValue={rule?.name ?? ''} placeholder="Ex.: Guia de ansiedade" className={`${inputClass} mt-1`} />
        </label>
        <label className="block">
          <span className={labelClass}>Palavras-chave (separe por vírgula)</span>
          <input name="keywords" defaultValue={rule?.keywords.join(', ') ?? ''} placeholder="guia, quero, eu quero" className={`${inputClass} mt-1`} />
        </label>
      </div>
      <label className="block">
        <span className={labelClass}>Mensagem da DM (use {'{nome}'} para o @ da pessoa)</span>
        <textarea
          name="dm_text"
          rows={3}
          maxLength={900}
          defaultValue={rule?.dm_text ?? ''}
          placeholder="Oi {nome}! Que bom que você se interessou. Aqui está o material: https://... Se quiser conversar, me chama no WhatsApp: https://wa.me/55..."
          className={`${inputClass} mt-1`}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={labelClass}>Resposta pública no comentário (opcional)</span>
          <input name="public_reply" defaultValue={rule?.public_reply ?? ''} placeholder="Te mandei no direct! 💛" className={`${inputClass} mt-1`} />
        </label>
        <label className="block">
          <span className={labelClass}>Só neste post (ID do post, opcional)</span>
          <input name="media_id" defaultValue={rule?.media_id ?? ''} placeholder="Vazio = qualquer post" className={`${inputClass} mt-1`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm text-ice">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? true} /> Ligada
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="create_lead" defaultChecked={rule?.create_lead ?? true} /> Criar lead em Leads
        </label>
        <Button type="submit" variant="primary">
          {rule ? 'Salvar regra' : 'Criar regra'}
        </Button>
      </div>
    </form>
  );
}

export default async function IntegracoesPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  await requireOsSession();
  const sp = await searchParams;
  const ig = await instagramStatus();
  const base = await publicBase();
  const db = getDb();
  const [{ data: rules }, { data: recent }] = ig.tableReady
    ? await Promise.all([
        db.from('os_ig_rules').select('*').order('created_at'),
        db.from('os_ig_comments').select('comment_id, username, text, status, created_at').order('created_at', { ascending: false }).limit(10),
      ])
    : [{ data: [] }, { data: [] }];
  const leadsToken = leadsWebhookToken();
  const leadsUrl = leadsToken ? `${base}/api/os/leads/webhook?token=${leadsToken}&origem=linkedin` : null;

  return (
    <>
      <PageTitle title="Instagram e integrações" description="Comentário com palavra-chave vira DM automática, o Direct cai em Conversas e os leads de fora chegam sozinhos." />
      <Flash ok={sp.ok} erro={sp.erro} />

      {!ig.tableReady ? (
        <Card>
          <p className="text-sm text-muted-light">
            Falta preparar o banco. Rode o arquivo <strong className="text-ice">instagram-supabase.sql</strong> no Supabase (SQL Editor) e recarregue a página.
          </p>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Status ok={ig.appSecret} label="App da Meta" hint={ig.appSecret ? 'Chave secreta do app configurada no Vercel.' : 'Falta colocar INSTAGRAM_APP_SECRET (chave secreta do app) no Vercel.'} />
        <Status
          ok={ig.connected}
          label="Conta do Instagram"
          hint={ig.connected ? `@${ig.username ?? 'conectada'}${ig.expiresAt ? ` · token renova sozinho (válido até ${new Date(ig.expiresAt).toLocaleDateString('pt-BR')})` : ' · token sem vencimento'}` : 'Ainda não conectada.'}
        />
        <Status ok={Boolean(leadsToken)} label="Entrada de leads (Waalaxy, n8n)" hint={leadsToken ? 'Endereço pronto, veja abaixo.' : 'Falta OS_LEADS_WEBHOOK_TOKEN no Vercel.'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="1. Conectar o Instagram" action={<AtSign aria-hidden className="h-4 w-4 text-muted" />}>
          <div className="space-y-4">
            <p className="text-sm text-muted-light">No painel do app da Meta (caso de uso do Instagram → Configurar webhooks), cole os dois dados abaixo, clique em Verificar e salvar e marque os campos comments e messages.</p>
            <Copy label="URL de retorno (callback)" value={`${base}/api/os/instagram/webhook`} />
            <Copy label="Token de verificação" value={ig.verifyToken ?? 'Falta INSTAGRAM_VERIFY_TOKEN no Vercel'} />
            {ig.connected ? (
              <form action={actionDisconnectInstagram}>
                <Button type="submit" variant="secondary">Desconectar @{ig.username}</Button>
              </form>
            ) : (
              <form action={actionConnectInstagram} className="space-y-2">
                <label className="block">
                  <span className={labelClass}>Token do usuário do sistema (BM → Usuários do sistema → Gerar token)</span>
                  <input name="token" type="password" autoComplete="off" required className={`${inputClass} mt-1 font-mono text-xs`} />
                </label>
                <label className="block">
                  <span className={labelClass}>ID da conta do Instagram (se o OS não achar sozinho)</span>
                  <input name="account_id" inputMode="numeric" placeholder="Ex.: 17841400000000000" className={`${inputClass} mt-1 font-mono text-xs`} />
                </label>
                <Button type="submit" variant="primary">
                  Conectar Instagram
                </Button>
                <p className="text-xs text-muted">O token fica cifrado no banco e não aparece de novo.</p>
              </form>
            )}
          </div>
        </Card>

        <Card title="Entrada de leads (Waalaxy, n8n, formulários)" action={<Webhook aria-hidden className="h-4 w-4 text-muted" />}>
          <div className="space-y-4">
            <p className="text-sm text-muted-light">
              Cole este endereço no Waalaxy (campanha → passo &quot;CRM Sync&quot; → Webhook) ou num fluxo do n8n. Cada contato vira lead em Leads, sem duplicar por LinkedIn, e-mail,
              telefone ou Instagram.
            </p>
            {leadsUrl ? <Copy label="Endereço para o Waalaxy (origem LinkedIn)" value={leadsUrl} /> : <p className="text-sm text-muted">Aparece aqui quando o token estiver no Vercel.</p>}
            <p className="flex items-start gap-2 text-xs text-muted">
              <Briefcase aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Troque &quot;origem=linkedin&quot; por outro nome (ex.: origem=site) para separar as fontes. Não compartilhe este endereço: ele tem a chave.
            </p>
          </div>
        </Card>
      </div>

      {ig.tableReady ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_22rem]">
          <Card title="2. Regras de palavra-chave">
            <div className="space-y-6">
              <p className="text-sm text-muted-light">
                Quando alguém comentar uma palavra-chave num post, o OS manda uma DM para a pessoa (uma por comentário, regra da Meta) e, se quiser, responde no comentário. A conversa
                aparece em Conversas e o agente de Recepção pode continuar pelo Direct.
              </p>
              {((rules ?? []) as IgRule[]).map((r) => (
                <div key={r.id} className="rounded-lg border border-surface-soft p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-ice">
                      {r.name} <span className="text-xs font-normal text-muted">· {r.matched_count} DM(s) enviadas</span>
                    </p>
                    <form action={actionDeleteIgRule}>
                      <input type="hidden" name="id" value={r.id} />
                      <button type="submit" className="text-xs text-rose-400 hover:underline">
                        Apagar
                      </button>
                    </form>
                  </div>
                  <RuleForm rule={r} />
                </div>
              ))}
              <div className="rounded-lg border border-dashed border-surface-soft p-4">
                <p className="mb-3 text-sm font-medium text-ice">Nova regra</p>
                <RuleForm />
              </div>
            </div>
          </Card>
          <Card title="Últimos comentários">
            {(recent ?? []).length ? (
              <ul className="space-y-3">
                {(recent ?? []).map((c) => (
                  <li key={c.comment_id} className="text-sm">
                    <p className="text-ice">
                      @{c.username ?? 'alguém'} <span className="text-xs text-muted">· {ago(c.created_at)}</span>
                    </p>
                    <p className="truncate text-xs text-muted-light">{c.text}</p>
                    <p className="text-xs text-muted">{c.status === 'respondido' ? 'DM enviada' : c.status === 'sem_regra' ? 'Sem palavra-chave' : c.status === 'falhou' ? 'Falhou' : c.status}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nenhum comentário recebido ainda.</p>
            )}
          </Card>
        </div>
      ) : null}
    </>
  );
}
