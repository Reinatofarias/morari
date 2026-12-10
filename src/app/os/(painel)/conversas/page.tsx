import type { Metadata } from 'next';
import Link from 'next/link';
import { Bot, BotOff, Check, Send } from 'lucide-react';
import { actionMarkRead, actionSendMessage, actionToggleSecretary } from '@/app/os/actions';
import { Button, Empty, Flash, inputClass, PageTitle, SetupNotice } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { ago, phoneLabel } from '@/lib/os/format';
import { conversationMessages, conversationsList, getSettingsSafe } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { timeInZone } from '@/lib/os/time';
import { isWindowOpen } from '@/lib/os/whatsapp';

export const metadata: Metadata = { title: 'Conversas' };

const MSG_STATUS: Record<string, string> = {
  rascunho: 'Rascunho · aguardando sua aprovação em Hoje',
  pendente: 'Enviando…',
  enviada: 'Enviada',
  entregue: 'Entregue',
  lida: 'Lida',
  falhou: 'Falhou',
};

export default async function ConversasPage({ searchParams }: { searchParams: Promise<{ c?: string; f?: string; ok?: string; erro?: string }> }) {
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
  const all = await conversationsList();
  const filter = sp.f === 'todas' ? 'todas' : 'responder';
  const list = filter === 'todas' ? all : all.filter((c) => c.needs_reply || c.unread_count > 0);
  const selected = all.find((c) => c.id === sp.c) ?? null;
  const messages = selected ? await conversationMessages(selected.id) : [];
  const windowOpen = selected ? isWindowOpen(selected.last_inbound_at) : false;
  const pending = all.filter((c) => c.needs_reply).length;

  return (
    <>
      <PageTitle title="Conversas" description={pending ? `${pending} esperando resposta` : 'Tudo respondido'} />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="grid overflow-hidden rounded-xl border border-surface-soft bg-surface md:grid-cols-[300px_1fr]" style={{ minHeight: 560 }}>
        <aside className={`border-surface-soft md:border-r ${selected ? 'hidden md:block' : ''}`}>
          <div className="flex gap-2 border-b border-surface-soft p-3">
            {[
              ['responder', 'Para responder'],
              ['todas', 'Todas'],
            ].map(([k, label]) => (
              <Link
                key={k}
                href={osHref(base, `/conversas?f=${k}`)}
                className={`rounded-full border px-3 py-1 text-xs ${filter === k ? 'border-gold bg-gold/10 text-ice' : 'border-surface-soft text-muted-light hover:text-ice'}`}
              >
                {label}
              </Link>
            ))}
          </div>
          {list.length === 0 ? (
            <div className="p-4">
              <Empty>{filter === 'responder' ? 'Ninguém esperando resposta.' : 'Nenhuma conversa ainda. Elas aparecem quando o WhatsApp estiver conectado.'}</Empty>
            </div>
          ) : (
            <ul className="max-h-[640px] divide-y divide-surface-soft overflow-y-auto">
              {list.map((c) => (
                <li key={c.id}>
                  <Link
                    href={osHref(base, `/conversas?c=${c.id}${filter === 'todas' ? '&f=todas' : ''}`)}
                    className={`block px-4 py-3 hover:bg-surface-soft/40 ${selected?.id === c.id ? 'bg-surface-soft/60' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-ice">{c.display_name || phoneLabel(c.external_id)}</span>
                      {c.unread_count > 0 ? <span className="rounded-full bg-gold px-1.5 text-[11px] font-semibold text-background">{c.unread_count}</span> : null}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-light">
                      {c.patient_id ? 'Paciente' : 'Contato'} · {c.last_message_at ? ago(c.last_message_at) : '—'}
                      {!c.secretary_enabled ? ' · secretária desligada' : ''}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className={`flex flex-col ${selected ? '' : 'hidden md:flex'}`}>
          {!selected ? (
            <div className="m-auto p-8 text-center text-sm text-muted-light">Escolha uma conversa à esquerda.</div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-soft px-4 py-3">
                <div>
                  <Link href={osHref(base, '/conversas')} className="mb-1 block text-xs text-muted-light md:hidden">
                    ← Conversas
                  </Link>
                  <p className="font-medium text-ice">{selected.display_name || phoneLabel(selected.external_id)}</p>
                  <p className="text-xs text-muted-light">
                    {phoneLabel(selected.external_id)}
                    {selected.patient_id ? (
                      <>
                        {' · '}
                        <Link href={osHref(base, `/pacientes/${selected.patient_id}`)} className="text-gold hover:underline">
                          ver paciente
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <div className="flex gap-2">
                  <form action={actionToggleSecretary}>
                    <input type="hidden" name="conversation_id" value={selected.id} />
                    <input type="hidden" name="enabled" value={selected.secretary_enabled ? '0' : '1'} />
                    <Button variant="secondary" className="text-xs">
                      {selected.secretary_enabled ? <BotOff aria-hidden className="h-4 w-4" /> : <Bot aria-hidden className="h-4 w-4" />}
                      {selected.secretary_enabled ? 'Desligar secretária' : 'Ligar secretária'}
                    </Button>
                  </form>
                  {selected.needs_reply || selected.unread_count > 0 ? (
                    <form action={actionMarkRead}>
                      <input type="hidden" name="conversation_id" value={selected.id} />
                      <Button variant="ghost" className="text-xs">
                        <Check aria-hidden className="h-4 w-4" /> Resolvida
                      </Button>
                    </form>
                  ) : null}
                </div>
              </header>

              <ol className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: 520 }}>
                {messages.length === 0 ? <Empty>Sem mensagens.</Empty> : null}
                {messages.map((m) => {
                  const mine = m.direction === 'out';
                  return (
                    <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
                          m.status === 'rascunho'
                            ? 'border border-dashed border-violet-400/60 bg-violet-400/10 text-violet-50'
                            : m.status === 'falhou'
                              ? 'border border-rose-400/50 bg-rose-400/10 text-rose-50'
                              : mine
                                ? 'bg-gold/15 text-ice'
                                : 'bg-surface-soft text-ice'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.body || (m.media_type ? `[${m.media_type}]` : '')}</p>
                        <p className="mt-1 text-[11px] opacity-70">
                          {timeInZone(new Date(m.created_at), tz)}
                          {mine ? ` · ${m.author === 'secretaria' ? 'Secretária' : 'Você'} · ${MSG_STATUS[m.status] ?? m.status}` : ''}
                          {m.error ? ` · ${m.error}` : ''}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <footer className="border-t border-surface-soft p-3">
                {windowOpen ? (
                  <form action={actionSendMessage} className="flex gap-2">
                    <input type="hidden" name="conversation_id" value={selected.id} />
                    <textarea name="body" rows={2} required placeholder="Escreva sua resposta…" className={`${inputClass} flex-1 resize-none`} />
                    <Button aria-label="Enviar" className="self-end">
                      <Send aria-hidden className="h-4 w-4" />
                    </Button>
                  </form>
                ) : (
                  <p className="text-xs text-amber-200">
                    Faz mais de 24h que esta pessoa escreveu. O WhatsApp só permite mensagens livres dentro dessa janela; fora dela, só modelos aprovados (lembrete, proposta de horários).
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
