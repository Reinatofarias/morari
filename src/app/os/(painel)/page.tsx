import type { Metadata } from 'next';
import { EmptyLine, Panel } from '@/components/os/Panel';
import { OS_TIMEZONE, greetingFor, longDate, osHref } from '@/lib/os/config';
import { requireOsSession } from '@/lib/os/server';
import { getTodaySessions } from '@/lib/os/today';

export const metadata: Metadata = { title: 'Hoje' };

const STATUS_LABEL: Record<string, string> = {
  confirmado: 'Confirmada',
  concluido: 'Realizada',
  cancelado: 'Cancelada',
};

export default async function HojePage() {
  const base = await requireOsSession();
  const now = new Date();
  const today = await getTodaySessions(now);

  return (
    <>
      <header className="mb-8">
        <p className="text-base capitalize text-muted-light">{longDate(now, OS_TIMEZONE)}</p>
        <h1 className="mt-1 font-display text-3xl text-ice">{greetingFor(now, OS_TIMEZONE)}, Matheus</h1>
      </header>

      <div className="space-y-5">
        {/* Os três blocos ficam sempre nesta ordem */}
        <Panel title="Sessões de hoje" action={{ href: osHref(base, '/agenda'), label: 'Abrir agenda' }}>
          {!today.ok ? (
            <EmptyLine>
              {today.reason === 'not_configured'
                ? 'A agenda ainda não está ligada a este ambiente.'
                : 'Não consegui ler a agenda agora. Tente atualizar a página.'}
            </EmptyLine>
          ) : today.sessions.length === 0 ? (
            <EmptyLine>Nenhuma sessão marcada para hoje.</EmptyLine>
          ) : (
            <ul className="divide-y divide-surface-soft">
              {today.sessions.map((s) => (
                <li key={s.id} className="flex items-center gap-4 py-3">
                  <span className="w-28 shrink-0 tabular-nums text-base text-ice">
                    {s.start} – {s.end}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-base text-ice">{s.name}</span>
                  <span className="shrink-0 text-sm text-muted-light">{STATUS_LABEL[s.status] ?? s.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Esperando sua resposta">
          <EmptyLine>As conversas do WhatsApp aparecem aqui quando a secretária estiver ligada (Fase 2).</EmptyLine>
        </Panel>

        <Panel title="Para você decidir">
          <EmptyLine>Remarcações e conflitos de agenda aparecem aqui (Fases 1 e 2).</EmptyLine>
        </Panel>
      </div>
    </>
  );
}
