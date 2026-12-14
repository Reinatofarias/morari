'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Video, X } from 'lucide-react';

export type GridCardInfo = {
  title: string;
  when: string;
  status?: string;
  note?: string;
  meetUrl?: string | null;
  href?: string;
};

/** Cartão da grade semanal: ao clicar, abre os detalhes com o link do Meet. */
export function GridCard({
  info,
  className,
  style,
  children,
}: {
  info: GridCardInfo;
  className: string;
  style: React.CSSProperties;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!info.meetUrl) return;
    try {
      await navigator.clipboard.writeText(info.meetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* sem permissão de área de transferência: o link continua visível */
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className={`${className} cursor-pointer text-left hover:-translate-y-px hover:os-shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40`}
        style={style}
        aria-haspopup="dialog"
      >
        {children}
        {info.meetUrl ? <Video aria-hidden className="absolute right-1.5 top-1.5 h-3.5 w-3.5 opacity-70" /> : null}
      </button>
      <dialog
        ref={ref}
        onClick={(e) => {
          if (e.target === ref.current) ref.current?.close();
        }}
        className="m-auto w-[min(92vw,420px)] rounded-xl border border-surface-soft bg-surface p-0 text-ice os-shadow-lg backdrop:bg-black/50"
      >
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold">{info.title}</h2>
              <p className="mt-0.5 font-mono text-sm tabular-nums text-muted-light">{info.when}</p>
              {info.status ? <p className="mt-1 text-xs text-muted-light">{info.status}</p> : null}
            </div>
            <button type="button" onClick={() => ref.current?.close()} className="rounded-md p-1 text-muted-light hover:bg-surface-soft hover:text-ice" aria-label="Fechar">
              <X className="h-4 w-4" />
            </button>
          </div>
          {info.note ? <p className="text-sm text-muted-light">{info.note}</p> : null}
          {info.meetUrl ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-light">Link do Meet</p>
              <div className="flex items-center gap-2">
                <a
                  href={info.meetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-gold px-3 text-sm font-semibold text-background hover:bg-gold/90"
                >
                  <Video aria-hidden className="h-4 w-4" /> Entrar no Meet
                </a>
                <button
                  type="button"
                  onClick={copy}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-surface-soft px-3 text-sm text-muted-light hover:text-ice"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <p className="truncate font-mono text-xs text-muted">{info.meetUrl}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-light">Sem link do Meet neste horário.</p>
          )}
          {info.href ? (
            <Link href={info.href} className="inline-flex items-center gap-1.5 text-sm text-gold hover:underline">
              Abrir sessão <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
