import Link from 'next/link';
import { actionApproveTask, actionDismissTask, actionKeepSession } from '@/app/os/actions';
import { osHref } from '@/lib/os/config';
import { ago, TASK_KIND_LABEL } from '@/lib/os/format';
import { Button, Empty, inputClass } from './ui';

type Task = {
  id: string;
  kind: string;
  priority: string;
  title: string;
  detail: string | null;
  patient_id: string | null;
  session_id: string | null;
  conversation_id: string | null;
  message_id: string | null;
  payload: { type?: string } | null;
  created_at: string;
};

/** Fila de pendências: o que precisa de uma decisão do Matheus. */
export function TaskList({ tasks, base, back }: { tasks: Task[]; base: '' | '/os'; back: string }) {
  if (tasks.length === 0) return <Empty>Nada esperando por você agora.</Empty>;
  return (
    <ul className="divide-y divide-surface-soft">
      {tasks.map((t) => {
        const urgent = t.priority === 'urgente';
        const isTemplate = t.payload?.type === 'modelo';
        const editable = t.kind === 'aprovar_mensagem' && !!t.message_id && !isTemplate;
        return (
          <li key={t.id} className={`py-4 ${urgent ? '-mx-5 border-l-2 border-rose-400 bg-rose-400/5 px-5' : ''}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                  urgent ? 'bg-rose-400/20 text-rose-100' : 'bg-surface-soft text-muted-light'
                }`}
              >
                {TASK_KIND_LABEL[t.kind] ?? t.kind}
              </span>
              <span className="text-xs text-muted">{ago(t.created_at)}</span>
            </div>
            <p className="mt-1.5 text-[15px] font-medium text-ice">{t.title}</p>

            <form className="mt-2 space-y-2">
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="back" value={back} />
              {editable ? (
                <textarea name="reply" defaultValue={t.detail ?? ''} rows={3} className={inputClass} aria-label="Resposta que será enviada" />
              ) : t.detail ? (
                <p className="whitespace-pre-line rounded-lg bg-background/60 px-3 py-2 text-sm text-muted-light">{t.detail}</p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {t.kind === 'aprovar_mensagem' ? (
                  <Button formAction={actionApproveTask}>Aprovar e enviar</Button>
                ) : null}
                {t.kind === 'conflito_agenda' && t.session_id ? (
                  <>
                    <Link href={osHref(base, `/agenda/sessao/${t.session_id}`)} className="rounded-lg bg-gold px-3.5 py-2 text-sm font-medium text-background">
                      Remarcar
                    </Link>
                    <input type="hidden" name="id_session" value={t.session_id} />
                  </>
                ) : null}
                {t.conversation_id ? (
                  <Link href={osHref(base, `/conversas?c=${t.conversation_id}`)} className="rounded-lg border border-surface-soft px-3.5 py-2 text-sm text-ice hover:border-gold/60">
                    Abrir conversa
                  </Link>
                ) : null}
                {t.session_id && t.kind !== 'conflito_agenda' ? (
                  <Link href={osHref(base, `/agenda/sessao/${t.session_id}`)} className="rounded-lg border border-surface-soft px-3.5 py-2 text-sm text-ice hover:border-gold/60">
                    Ver sessão
                  </Link>
                ) : null}
                {t.patient_id && !t.conversation_id && !t.session_id ? (
                  <Link href={osHref(base, `/pacientes/${t.patient_id}`)} className="rounded-lg border border-surface-soft px-3.5 py-2 text-sm text-ice hover:border-gold/60">
                    Ver paciente
                  </Link>
                ) : null}
                {t.kind !== 'aprovar_mensagem' ? (
                  <Button variant="secondary" formAction={actionDismissTask} name="resolved" value="1">
                    Resolvido
                  </Button>
                ) : null}
                <Button variant="ghost" formAction={actionDismissTask}>
                  Descartar
                </Button>
              </div>
            </form>
            {t.kind === 'conflito_agenda' && t.session_id ? (
              <form action={actionKeepSession} className="mt-2">
                <input type="hidden" name="id" value={t.session_id} />
                <input type="hidden" name="back" value={back} />
                <Button variant="ghost" className="px-0 text-xs underline">
                  Manter a sessão nesse horário mesmo assim
                </Button>
              </form>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
