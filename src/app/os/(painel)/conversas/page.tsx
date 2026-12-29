import type { Metadata } from 'next';
import Link from 'next/link';
import { Archive, ArchiveRestore, Bot, Camera, MessageCircle, Check, CheckCheck, Clock, Hand, Pin, PinOff, Search, Tag, TriangleAlert, UserRound } from 'lucide-react';
import {
  actionApproveDraft,
  actionConversationFlag,
  actionConversationTags,
  actionDiscardDraft,
  actionMarkRead,
  actionSendMessage,
  actionTakeOver,
} from '@/app/os/actions';
import { AutoRefresh, Avatar, Composer } from '@/components/os/chat/ChatClient';
import { Flash, PageTitle, SetupNotice } from '@/components/os/ui';
import { listAgents } from '@/lib/os/agents';
import { osHref } from '@/lib/os/config';
import { phoneLabel } from '@/lib/os/format';
import { conversationMessages, conversationsList, getSettingsSafe, type ConversationItem } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { addDaysToKey, dateKeyInZone, formatDateLong, timeInZone } from '@/lib/os/time';
import { isWindowOpen } from '@/lib/os/whatsapp';

export const metadata: Metadata = { title: 'Conversas' };

const FILTERS = [
  ['todas', 'Todas'],
  ['naolidas', 'Não lidas'],
  ['responder', 'Para responder'],
  ['comresposta', 'Com resposta'],
  ['pacientes', 'Pacientes'],
  ['leads', 'Leads'],
  ['agente', 'Com agente'],
] as const;
type Filter = (typeof FILTERS)[number][0];
const CHANNELS = [
  ['', 'Todos os canais'],
  ['whatsapp', 'WhatsApp'],
  ['instagram', 'Instagram'],
] as const;

function nameOf(c: Pick<ConversationItem, 'display_name' | 'external_id'>) {
  return c.display_name || phoneLabel(c.external_id);
}

function channelLabel(c: Pick<ConversationItem, 'channel' | 'external_id'>) {
  return c.channel === 'instagram' ? 'Instagram Direct' : phoneLabel(c.external_id);
}

function listTime(iso: string | null, tz: string, todayKey: string) {
  if (!iso) return '';
  const d = new Date(iso);
  const key = dateKeyInZone(d, tz);
  if (key === todayKey) return timeInZone(d, tz);
  if (key === addDaysToKey(todayKey, -1)) return 'Ontem';
  return key.slice(8, 10) + '/' + key.slice(5, 7);
}

function dayLabel(key: string, tz: string, todayKey: string) {
  if (key === todayKey) return 'Hoje';
  if (key === addDaysToKey(todayKey, -1)) return 'Ontem';
  return formatDateLong(new Date(`${key}T12:00:00Z`), tz);
}

function Ticks({ status }: { status: string }) {
  if (status === 'pendente') return <Clock aria-label="Enviando" className="h-3.5 w-3.5" />;
  if (status === 'enviada') return <Check aria-label="Enviada" className="h-3.5 w-3.5" />;
  if (status === 'entregue') return <CheckCheck aria-label="Entregue" className="h-3.5 w-3.5" />;
  if (status === 'lida') return <CheckCheck aria-label="Lida" className="h-3.5 w-3.5 text-sky-400" />;
  if (status === 'falhou') return <TriangleAlert aria-label="Falhou" className="h-3.5 w-3.5 text-rose-400" />;
  return null;
}

export default async function ConversasPage({ searchParams }: { searchParams: Promise<{ c?: string; f?: string; q?: string; t?: string; ch?: string; ok?: string; erro?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  if (!settings) {
    return (
      <>
        <PageTitle title="Conversas" />
        <SetupNotice />
      </>
    );
  }
  const tz = settings.timezone;
  const now = new Date();
  const todayKey = dateKeyInZone(now, tz);
  const [all, agents] = await Promise.all([conversationsList(), listAgents()]);
  const agentName = (slug: string | null) => (slug ? (agents?.find((a) => a.slug === slug)?.name ?? 'Agente') : null);
  const anyAgentOn = Boolean(agents?.some((a) => a.enabled));

  // Compatível com links antigos (?f=arquivadas)
  const archivedTab = sp.t === 'arquivadas' || sp.f === 'arquivadas';
  const filter: Filter = (FILTERS.find(([k]) => k === sp.f)?.[0] ?? 'todas') as Filter;
  const channel = sp.ch === 'whatsapp' || sp.ch === 'instagram' ? sp.ch : '';
  const q = (sp.q ?? '').trim().toLowerCase();
  const humanNow = (c: ConversationItem) => Boolean(c.human_until && new Date(c.human_until) > now);
  const list = all
    .filter((c) => (archivedTab ? c.archived : !c.archived))
    .filter((c) => !channel || (c.channel ?? 'whatsapp') === channel)
    .filter((c) => {
      if (filter === 'naolidas') return c.unread_count > 0;
      if (filter === 'responder') return c.needs_reply || c.unread_count > 0;
      if (filter === 'comresposta') return Boolean(c.last_inbound_at);
      if (filter === 'pacientes') return Boolean(c.patient_id);
      if (filter === 'leads') return Boolean(c.lead_id) && !c.patient_id;
      if (filter === 'agente') return Boolean(c.agent_slug) && !humanNow(c);
      return true;
    })
    .filter((c) => !q || nameOf(c).toLowerCase().includes(q) || c.external_id.includes(q.replace(/\D/g, '') || '§') || c.tags.some((t) => t.includes(q)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));

  const selected = all.find((c) => c.id === sp.c) ?? null;
  const messages = selected ? await conversationMessages(selected.id) : [];
  const windowOpen = selected
    ? selected.channel === 'instagram'
      ? Boolean(selected.last_inbound_at && now.getTime() - new Date(selected.last_inbound_at).getTime() < 24 * 3600000 - 5 * 60000)
      : isWindowOpen(selected.last_inbound_at)
    : false;
  const pending = all.filter((c) => c.needs_reply && !c.archived).length;
  const archivedCount = all.filter((c) => c.archived).length;
  const link = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { t: archivedTab ? 'arquivadas' : undefined, f: filter === 'todas' ? undefined : filter, ch: channel || undefined, q: sp.q, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return osHref(base, `/conversas?${p.toString()}`);
  };

  // Agrupa mensagens por dia
  const groups: { key: string; items: typeof messages }[] = [];
  for (const m of messages) {
    const key = dateKeyInZone(new Date(m.created_at), tz);
    if (groups.at(-1)?.key !== key) groups.push({ key, items: [] });
    groups.at(-1)!.items.push(m);
  }

  const selHuman = selected ? humanNow(selected) : false;
  const selAgent = selected ? agentName(selected.agent_slug) : null;

  return (
    <>
      <AutoRefresh seconds={8} />
      <PageTitle title="Conversas" description={pending ? `${pending} esperando resposta` : 'Tudo respondido'} />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="grid h-[calc(100dvh-13rem)] min-h-[520px] overflow-hidden *:min-w-0 rounded-2xl border border-surface-soft bg-surface os-shadow md:grid-cols-[340px_1fr]">
        {/* Lista */}
        <aside className={`flex min-h-0 flex-col border-surface-soft md:border-r ${selected ? 'hidden md:flex' : 'flex'}`}>
          <div className="space-y-3 border-b border-surface-soft p-3">
            <form action={osHref(base, '/conversas')} className="relative">
              <input type="hidden" name="f" value={filter} />
              {archivedTab ? <input type="hidden" name="t" value="arquivadas" /> : null}
              {channel ? <input type="hidden" name="ch" value={channel} /> : null}
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                name="q"
                defaultValue={sp.q}
                placeholder="Pesquisar nome, número ou etiqueta"
                aria-label="Pesquisar conversas"
                className="h-10 w-full rounded-full border border-surface-soft bg-background/40 pl-9 pr-3 text-sm text-ice outline-none placeholder:text-muted focus:border-gold"
              />
            </form>
            <div className="grid grid-cols-2 rounded-lg bg-surface-soft/50 p-0.5 text-sm" role="tablist" aria-label="Situação">
              {(
                [
                  ['ativas', 'Ativas', !archivedTab, null],
                  ['arquivadas', 'Arquivadas', archivedTab, archivedCount],
                ] as const
              ).map(([k, label, on, n]) => (
                <Link
                  key={k}
                  role="tab"
                  aria-selected={on}
                  href={link({ t: k === 'arquivadas' ? 'arquivadas' : undefined, c: undefined })}
                  className={`rounded-md py-1.5 text-center font-medium transition-colors ${on ? 'bg-surface text-ice shadow-sm' : 'text-muted-light hover:text-ice'}`}
                >
                  {label}
                  {n ? <span className="ml-1 text-xs text-muted">{n}</span> : null}
                </Link>
              ))}
            </div>
            <nav aria-label="Canal" className="flex gap-1.5">
              {CHANNELS.map(([k, label]) => (
                <Link
                  key={k || 'todos'}
                  href={link({ ch: k || undefined, c: undefined })}
                  aria-current={channel === k ? 'page' : undefined}
                  title={label}
                  className={`grid h-8 min-w-8 place-items-center rounded-full px-2.5 text-xs font-medium transition-colors ${
                    channel === k ? 'bg-gold/15 text-gold ring-1 ring-gold/40' : 'bg-surface-soft/60 text-muted-light hover:text-ice'
                  }`}
                >
                  {k === '' ? 'Todos' : k === 'whatsapp' ? <MessageCircle aria-label="WhatsApp" className="h-4 w-4" /> : <Camera aria-label="Instagram" className="h-4 w-4" />}
                </Link>
              ))}
            </nav>
            <nav aria-label="Filtros" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
              {FILTERS.map(([k, label]) => (
                <Link
                  key={k}
                  href={link({ f: k, c: undefined })}
                  aria-current={filter === k ? 'page' : undefined}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    filter === k ? 'bg-gold text-background' : 'bg-surface-soft/60 text-muted-light hover:text-ice'
                  }`}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>

          {list.length === 0 ? (
            <p className="m-auto max-w-[240px] p-6 text-center text-sm text-muted-light">
              {q ? 'Nada encontrado.' : archivedTab ? 'Nenhuma conversa arquivada.' : filter === 'naolidas' ? 'Tudo lido.' : filter === 'responder' ? 'Ninguém esperando resposta.' : 'Nenhuma conversa aqui. Elas aparecem quando o WhatsApp estiver conectado.'}
            </p>
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {list.map((c) => {
                const active = selected?.id === c.id;
                const unread = c.unread_count > 0;
                return (
                  <li key={c.id}>
                    <Link
                      href={link({ c: c.id })}
                      className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${active ? 'bg-surface-soft/70' : 'hover:bg-surface-soft/40'}`}
                    >
                      <span className="relative shrink-0">
                        <Avatar name={nameOf(c)} url={c.avatar_url} />
                        {c.channel === 'instagram' ? (
                          <Camera aria-label="Instagram" className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-surface p-0.5 text-pink-400" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1 border-b border-surface-soft/60 pb-2.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-[15px] ${unread ? 'font-semibold text-ice' : 'font-medium text-ice'}`}>{nameOf(c)}</span>
                          <span className={`shrink-0 text-[11px] ${unread ? 'font-semibold text-gold' : 'text-muted'}`}>{listTime(c.last_message_at, tz, todayKey)}</span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5">
                          {c.agent_slug && !humanNow(c) ? <Bot aria-label="Agente atendendo" className="h-3.5 w-3.5 shrink-0 text-gold" /> : null}
                          {humanNow(c) ? <Hand aria-label="Equipe atendendo" className="h-3.5 w-3.5 shrink-0 text-sky-400" /> : null}
                          <span className={`truncate text-[13px] ${unread ? 'text-ice' : 'text-muted-light'}`}>
                            {c.last_preview ?? (c.patient_id ? 'Paciente' : c.lead_id ? 'Lead' : 'Contato')}
                          </span>
                          <span className="ml-auto flex shrink-0 items-center gap-1">
                            {c.pinned ? <Pin aria-label="Fixada" className="h-3.5 w-3.5 text-muted" /> : null}
                            {unread ? (
                              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1.5 text-[11px] font-semibold text-background">{c.unread_count}</span>
                            ) : null}
                          </span>
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Janela da conversa */}
        <section className={`min-h-0 flex-col ${selected ? 'flex' : 'hidden md:flex'}`}>
          {!selected ? (
            <div className="m-auto max-w-xs p-8 text-center">
              <p className="text-sm font-medium text-ice">Escolha uma conversa</p>
              <p className="mt-1 text-xs text-muted-light">
                {anyAgentOn ? 'Os agentes atendem sozinhos. Você pode assumir qualquer conversa a qualquer momento.' : 'Quando o WhatsApp e os agentes estiverem ligados, o atendimento aparece aqui em tempo real.'}
              </p>
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-surface-soft px-3 py-2.5">
                <Link href={link({ c: undefined })} aria-label="Voltar" className="-ml-1 rounded-md px-1.5 py-1 text-muted-light hover:text-ice md:hidden">
                  ←
                </Link>
                <Avatar name={nameOf(selected)} url={selected.avatar_url} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ice">{nameOf(selected)}</p>
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-light">
                    <span>{channelLabel(selected)}</span>
                    <span aria-hidden>·</span>
                    {selected.patient_id ? (
                      <Link href={osHref(base, `/pacientes/${selected.patient_id}`)} className="text-gold hover:underline">
                        Paciente
                      </Link>
                    ) : selected.lead_id ? (
                      <Link href={osHref(base, `/leads/${selected.lead_id}`)} className="text-gold hover:underline">
                        Lead
                      </Link>
                    ) : (
                      <span>Contato novo</span>
                    )}
                    <span aria-hidden>·</span>
                    {selHuman ? (
                      <span className="text-sky-400">Você está atendendo</span>
                    ) : selAgent && selected.secretary_enabled ? (
                      <span className="text-gold">{selAgent} atendendo</span>
                    ) : (
                      <span>Sem agente</span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {anyAgentOn ? (
                    <form action={actionTakeOver}>
                      <input type="hidden" name="conversation_id" value={selected.id} />
                      <input type="hidden" name="take" value={selHuman ? '0' : '1'} />
                      <button
                        className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                          selHuman ? 'border border-gold/50 text-gold hover:bg-gold/10' : 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                        }`}
                      >
                        {selHuman ? <Bot aria-hidden className="h-3.5 w-3.5" /> : <Hand aria-hidden className="h-3.5 w-3.5" />}
                        {selHuman ? 'Devolver ao agente' : 'Assumir'}
                      </button>
                    </form>
                  ) : null}
                  {selected.needs_reply || selected.unread_count > 0 ? (
                    <form action={actionMarkRead}>
                      <input type="hidden" name="conversation_id" value={selected.id} />
                      <button title="Marcar como resolvida" aria-label="Marcar como resolvida" className="grid h-8 w-8 place-items-center rounded-full text-muted-light hover:bg-surface-soft hover:text-ice">
                        <Check aria-hidden className="h-4 w-4" />
                      </button>
                    </form>
                  ) : null}
                  <form action={actionConversationFlag}>
                    <input type="hidden" name="conversation_id" value={selected.id} />
                    <input type="hidden" name="field" value="pinned" />
                    <input type="hidden" name="value" value={selected.pinned ? '0' : '1'} />
                    <button title={selected.pinned ? 'Desafixar' : 'Fixar'} aria-label={selected.pinned ? 'Desafixar' : 'Fixar'} className="grid h-8 w-8 place-items-center rounded-full text-muted-light hover:bg-surface-soft hover:text-ice">
                      {selected.pinned ? <PinOff aria-hidden className="h-4 w-4" /> : <Pin aria-hidden className="h-4 w-4" />}
                    </button>
                  </form>
                  <form action={actionConversationFlag}>
                    <input type="hidden" name="conversation_id" value={selected.id} />
                    <input type="hidden" name="field" value="archived" />
                    <input type="hidden" name="value" value={selected.archived ? '0' : '1'} />
                    <button title={selected.archived ? 'Desarquivar' : 'Arquivar'} aria-label={selected.archived ? 'Desarquivar' : 'Arquivar'} className="grid h-8 w-8 place-items-center rounded-full text-muted-light hover:bg-surface-soft hover:text-ice">
                      {selected.archived ? <ArchiveRestore aria-hidden className="h-4 w-4" /> : <Archive aria-hidden className="h-4 w-4" />}
                    </button>
                  </form>
                </div>
              </header>

              {/* Etiquetas */}
              <details className="border-b border-surface-soft px-4 py-1.5 text-xs">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-muted-light hover:text-ice">
                  <Tag aria-hidden className="h-3.5 w-3.5" />
                  {selected.tags.length ? (
                    selected.tags.map((t) => (
                      <span key={t} className="rounded-full bg-surface-soft px-2 py-0.5 text-ice">
                        {t}
                      </span>
                    ))
                  ) : (
                    <span>Adicionar etiquetas</span>
                  )}
                </summary>
                <form action={actionConversationTags} className="mt-2 flex gap-2 pb-1">
                  <input type="hidden" name="conversation_id" value={selected.id} />
                  <input
                    name="tags"
                    defaultValue={selected.tags.join(', ')}
                    placeholder="ex.: primeira consulta, retorno, empresa"
                    aria-label="Etiquetas separadas por vírgula"
                    className="h-8 flex-1 rounded-md border border-surface-soft bg-background/40 px-2 text-xs text-ice outline-none focus:border-gold"
                  />
                  <button className="rounded-md bg-surface-soft px-3 text-xs text-ice hover:bg-surface-soft/70">Salvar</button>
                </form>
              </details>

              {/* Mensagens: a mais nova embaixo, rolagem já começa no fim */}
              <div className="os-chat-bg flex min-h-0 flex-1 flex-col-reverse overflow-y-auto px-3 py-4 sm:px-6">
                <ol className="space-y-1.5">
                  {messages.length === 0 ? <li className="py-10 text-center text-sm text-muted-light">Sem mensagens ainda.</li> : null}
                  {groups.map((g) => (
                    <li key={g.key}>
                      <div className="sticky top-0 z-10 my-3 flex justify-center">
                        <span className="rounded-lg bg-surface/90 px-3 py-1 text-[11px] font-medium text-muted-light shadow-sm backdrop-blur">{dayLabel(g.key, tz, todayKey)}</span>
                      </div>
                      <ol className="space-y-1.5">
                        {g.items.map((m) => {
                          const mine = m.direction === 'out';
                          const draft = m.status === 'rascunho';
                          const who = m.author === 'matheus' ? 'Você' : m.agent_slug ? agentName(m.agent_slug) : m.author === 'secretaria' ? 'Secretária' : null;
                          return (
                            <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`relative max-w-[85%] rounded-2xl px-3 py-1.5 text-[14.5px] leading-snug shadow-sm sm:max-w-[70%] ${
                                  draft
                                    ? 'border border-dashed border-violet-400/70 bg-violet-400/10 text-ice'
                                    : m.status === 'falhou'
                                      ? 'border border-rose-400/50 bg-rose-400/10 text-ice'
                                      : mine
                                        ? 'rounded-tr-md bg-[var(--os-bubble-out)] text-ice'
                                        : 'rounded-tl-md bg-[var(--os-bubble-in)] text-ice'
                                }`}
                              >
                                {mine && who ? (
                                  <p className={`mb-0.5 flex items-center gap-1 text-[11px] font-semibold ${m.agent_slug ? 'text-gold' : 'text-sky-400'}`}>
                                    {m.agent_slug ? <Bot aria-hidden className="h-3 w-3" /> : <UserRound aria-hidden className="h-3 w-3" />}
                                    {who}
                                    {draft ? ' · rascunho para aprovar' : ''}
                                  </p>
                                ) : null}
                                {draft ? (
                                  <div className="space-y-2">
                                    <form action={actionApproveDraft} className="space-y-2">
                                      <input type="hidden" name="conversation_id" value={selected.id} />
                                      <input type="hidden" name="message_id" value={m.id} />
                                      <textarea
                                        name="reply"
                                        defaultValue={m.body}
                                        rows={3}
                                        aria-label="Texto do rascunho"
                                        className="w-full min-w-[240px] resize-y rounded-lg border border-surface-soft bg-surface px-2.5 py-2 text-sm text-ice outline-none focus:border-gold"
                                      />
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button className="rounded-full bg-gold px-3 py-1 text-xs font-semibold text-background hover:bg-gold-soft">Aprovar e enviar</button>
                                        <span className="text-[11px] text-muted-light">Se você corrigir, o agente aprende.</span>
                                      </div>
                                    </form>
                                    <form action={actionDiscardDraft}>
                                      <input type="hidden" name="conversation_id" value={selected.id} />
                                      <input type="hidden" name="message_id" value={m.id} />
                                      <button className="text-[11px] text-muted-light underline-offset-2 hover:text-rose-300 hover:underline">Descartar</button>
                                    </form>
                                  </div>
                                ) : (
                                  <p className="whitespace-pre-wrap break-words">
                                    {m.body || (m.media_type ? `[${m.media_type === 'audio' ? 'áudio' : m.media_type}]` : '')}
                                  </p>
                                )}
                                <p className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-muted">
                                  {m.error ? <span className="mr-1 text-rose-300">{m.error === 'fora_da_janela_24h' ? 'fora da janela de 24h' : m.error}</span> : null}
                                  {timeInZone(new Date(m.created_at), tz)}
                                  {mine && !draft ? <Ticks status={m.status} /> : null}
                                </p>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </li>
                  ))}
                </ol>
              </div>

              <footer className="border-t border-surface-soft bg-surface px-3 py-2.5">
                {windowOpen ? (
                  <>
                    {!selHuman && selAgent && selected.secretary_enabled ? (
                      <p className="mb-2 text-[11px] text-muted-light">Ao responder, o agente pausa nesta conversa e você assume.</p>
                    ) : null}
                    <Composer action={actionSendMessage} conversationId={selected.id} placeholder="Digite uma mensagem" />
                  </>
                ) : (
                  <p className="rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                    Faz mais de 24h que esta pessoa escreveu. Pela API oficial, fora dessa janela só saem modelos aprovados. Pela Evolution, a janela fica sempre aberta.
                  </p>
                )}
              </footer>
            </>
          )}
        </section>
      </div>
    </>
  );
}
