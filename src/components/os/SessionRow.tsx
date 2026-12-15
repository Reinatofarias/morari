import Link from 'next/link';
import { Video } from 'lucide-react';
import { actionSessionStatus } from '@/app/os/actions';
import { osHref } from '@/lib/os/config';
import type { SessionView } from '@/lib/os/queries';
import { timeInZone } from '@/lib/os/time';
import { Button, StatusBadge } from './ui';

/** Linha de sessão com as ações do dia: confirmar, realizada, falta. */
export function SessionRow({ s, tz, base, back, showDate }: { s: SessionView; tz: string; base: '' | '/os'; back: string; showDate?: string }) {
  const started = new Date(s.startsAt) <= new Date();
  const active = s.status === 'agendada' || s.status === 'confirmada';
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3 ${s.needsReschedule ? '-mx-5 border-l-2 border-rose-400 bg-rose-400/5 px-5' : ''}`}>
      <div className="w-28 shrink-0 tabular-nums">
        {showDate ? <p className="text-xs text-muted-light">{showDate}</p> : null}
        <p className="text-sm font-medium text-ice">
          {timeInZone(new Date(s.startsAt), tz)}
          <span className="text-muted-light"> – {timeInZone(new Date(s.endsAt), tz)}</span>
        </p>
      </div>
      <div className="min-w-0 flex-1 basis-[calc(100%-8rem)] sm:basis-0">
        {s.legacy ? (
          <p className="truncate text-sm font-medium text-ice">{s.name}</p>
        ) : (
          <Link href={osHref(base, `/agenda/sessao/${s.id}`)} className="block truncate text-sm font-medium text-ice hover:text-gold">
            {s.name}
          </Link>
        )}
        <p className="text-xs text-muted-light">
          {s.kind === 'diagnostico' ? 'Sessão de diagnóstico' : s.legacy ? 'Agenda antiga' : 'Sessão'} · {s.modality === 'online' ? 'Online' : 'Presencial'}
        </p>
      </div>
      <StatusBadge status={s.status} conflict={s.needsReschedule} rescheduled={s.rescheduled} />
      {s.meetUrl && active ? (
        <a href={s.meetUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-gold hover:underline">
          <Video aria-hidden className="h-4 w-4" /> Meet
        </a>
      ) : null}
      {!s.legacy && active ? (
        <form action={actionSessionStatus} className="flex gap-1.5">
          <input type="hidden" name="id" value={s.id} />
          <input type="hidden" name="back" value={back} />
          {started ? (
            <>
              <Button name="status" value="realizada" className="h-9 px-3 text-sm">
                Realizada
              </Button>
              <Button name="status" value="falta" variant="secondary" className="h-9 px-3 text-sm">
                Falta
              </Button>
            </>
          ) : s.status === 'agendada' ? (
            <Button name="status" value="confirmada" variant="secondary" className="h-9 px-3 text-sm">
              Confirmar
            </Button>
          ) : null}
        </form>
      ) : null}
    </li>
  );
}
