import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { randomUUID } from 'crypto';
import { Video } from 'lucide-react';
import { actionKeepSession, actionReschedule, actionSessionStatus } from '@/app/os/actions';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle, StatusBadge } from '@/components/os/ui';
import { availableSlots } from '@/lib/os/booking';
import { osHref } from '@/lib/os/config';
import { phoneLabel, whenLabel } from '@/lib/os/format';
import { getSession, getSettingsSafe } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { formatDateLong, timeInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Sessão' };

export default async function SessaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const base = await requireOsSession();
  const { id } = await params;
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  if (!settings) notFound();
  const session = await getSession(id);
  if (!session) notFound();
  const tz = settings.timezone;
  const start = new Date(session.startsAt);
  const started = start <= new Date();
  const active = session.status === 'agendada' || session.status === 'confirmada';
  const raw = session.raw as unknown as Record<string, string | null>;
  const options = active ? (await availableSlots({ settings, days: 21, ignoreSessionId: session.id })).slice(0, 40) : [];
  const back = `/agenda/sessao/${session.id}`;

  return (
    <>
      <Link href={osHref(base, '/agenda')} className="text-sm text-muted-light hover:text-ice">
        ← Agenda
      </Link>
      <PageTitle
        title={session.name}
        description={`${formatDateLong(start, tz)}, ${timeInZone(start, tz)} – ${timeInZone(new Date(session.endsAt), tz)}`}
        actions={<StatusBadge status={session.status} conflict={session.needsReschedule} rescheduled={session.rescheduled} />}
      />
      <Flash ok={sp.ok} erro={sp.erro} />

      {session.needsReschedule ? (
        <div className="mb-5 rounded-lg border border-rose-400/50 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
          Esta sessão caiu num horário que você bloqueou. Ela continua marcada até você decidir: remarque abaixo ou mantenha.
          <form action={actionKeepSession} className="mt-2">
            <input type="hidden" name="id" value={session.id} />
            <input type="hidden" name="back" value={back} />
            <Button variant="secondary" className="text-xs">
              Manter neste horário
            </Button>
          </form>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Detalhes">
          <dl className="space-y-3 text-sm">
            <Row label="Tipo" value={session.kind === 'diagnostico' ? 'Sessão de diagnóstico' : 'Sessão'} />
            <Row label="Modalidade" value={session.modality === 'online' ? 'Online' : 'Presencial'} />
            <Row label="WhatsApp" value={phoneLabel(raw.contact_whatsapp)} />
            <Row
              label="Origem"
              value={{ os: 'Marcada no OS', link_publico: 'Link público', secretaria: 'Secretária', importado: 'Importada' }[session.source] ?? session.source}
            />
            {raw.cancel_reason ? <Row label="Motivo" value={raw.cancel_reason} /> : null}
          </dl>
          {session.meetUrl ? (
            <a href={session.meetUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm text-gold hover:underline">
              <Video aria-hidden className="h-4 w-4" /> Entrar no Meet
            </a>
          ) : session.modality === 'online' && active ? (
            <p className="mt-4 text-xs text-muted-light">Sem link do Meet. Crie manualmente e envie pela conversa.</p>
          ) : null}
          {session.patientId ? (
            <Link href={osHref(base, `/pacientes/${session.patientId}`)} className="mt-4 block text-sm text-gold hover:underline">
              Ver paciente →
            </Link>
          ) : null}
          {raw.replaces_session_id ? (
            <Link href={osHref(base, `/agenda/sessao/${raw.replaces_session_id}`)} className="mt-2 block text-xs text-muted-light hover:text-ice">
              Remarcada a partir de outra sessão
            </Link>
          ) : null}
        </Card>

        <Card title="Registrar">
          {active ? (
            <form action={actionSessionStatus} className="space-y-3">
              <input type="hidden" name="id" value={session.id} />
              <input type="hidden" name="back" value={back} />
              {started ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button name="status" value="realizada">
                    Realizada
                  </Button>
                  <Button name="status" value="falta" variant="secondary">
                    Falta
                  </Button>
                </div>
              ) : session.status === 'agendada' ? (
                <Button name="status" value="confirmada" variant="secondary" className="w-full">
                  Marcar como confirmada
                </Button>
              ) : (
                <p className="text-sm text-muted-light">Confirmada. Depois do horário, registre se foi realizada ou falta.</p>
              )}
              <div className="border-t border-surface-soft pt-3">
                <label className="block space-y-1">
                  <span className={labelClass}>Motivo do cancelamento</span>
                  <input name="reason" className={inputClass} placeholder="Opcional" />
                </label>
                <Button name="status" value="cancelada" variant="danger" className="mt-2 w-full">
                  Cancelar sessão
                </Button>
              </div>
            </form>
          ) : (
            <Empty>Esta sessão já foi encerrada ({session.status}).</Empty>
          )}
        </Card>

        <Card title="Remarcar">
          {!active ? (
            <Empty>Só sessões agendadas ou confirmadas podem ser remarcadas.</Empty>
          ) : options.length === 0 ? (
            <Empty>Nenhum horário livre nas próximas 3 semanas.</Empty>
          ) : (
            <form action={actionReschedule} className="space-y-3">
              <input type="hidden" name="id" value={session.id} />
              <input type="hidden" name="key" value={randomUUID()} />
              <input type="hidden" name="back" value={back} />
              <label className="block space-y-1">
                <span className={labelClass}>Novo horário</span>
                <select name="start" required className={inputClass}>
                  {options.map((o) => (
                    <option key={o.start.toISOString()} value={o.start.toISOString()}>
                      {whenLabel(o.start.toISOString(), tz, { withWeekday: true })}
                    </option>
                  ))}
                </select>
              </label>
              <Button className="w-full">Remarcar</Button>
              <p className="text-xs text-muted">O novo horário é reservado antes de liberar o antigo. Se falhar, nada muda.</p>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-light">{label}</dt>
      <dd className="text-right text-ice">{value}</dd>
    </div>
  );
}
