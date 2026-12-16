import { BRAND } from '@/lib/os/brand';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

// Classes de campo reutilizadas nos formulários do OS
export const inputClass =
  'min-h-10 w-full rounded-lg border border-surface-soft bg-surface px-3 py-2 text-sm text-ice os-shadow outline-none transition-colors placeholder:text-muted hover:border-muted/60 focus:border-gold focus:ring-2 focus:ring-gold/20';
export const labelClass = 'block text-xs font-medium text-muted-light';

export const STATUS_STYLE: Record<string, { label: string; className: string }> = {
  proposta: { label: 'Proposta', className: 'border-violet-400/40 bg-violet-400/10 text-violet-200' },
  agendada: { label: 'Agendada', className: 'border-sky-400/40 bg-sky-400/10 text-sky-200' },
  confirmada: { label: 'Confirmada', className: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200' },
  realizada: { label: 'Realizada', className: 'border-gold/50 bg-gold/10 text-gold' },
  falta: { label: 'Falta', className: 'border-rose-400/40 bg-rose-400/10 text-rose-200' },
  cancelada: { label: 'Cancelada', className: 'border-surface-soft bg-surface-soft/50 text-muted-light' },
  remarcada: { label: 'Remarcada', className: 'border-amber-400/40 bg-amber-400/10 text-amber-200' },
  conflito: { label: 'Remarcar', className: 'border-rose-500/60 bg-rose-500/15 text-rose-100' },
};

export function StatusBadge({ status, conflict = false, rescheduled = false }: { status: string; conflict?: boolean; rescheduled?: boolean }) {
  const key = conflict ? 'conflito' : rescheduled ? 'remarcada' : status;
  const s = STATUS_STYLE[key] ?? { label: status, className: 'border-surface-soft text-muted-light' };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${s.className}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {s.label}
    </span>
  );
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-surface-soft bg-surface os-shadow ${className}`}>
      {title ? (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-surface-soft px-5 py-3">
          <h2 className="text-sm font-semibold tracking-tight text-ice">{title}</h2>
          {action}
        </div>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'default' }: { label: string; value: React.ReactNode; hint?: string; tone?: 'default' | 'gold' | 'alert' }) {
  const color = tone === 'gold' ? 'text-gold' : tone === 'alert' ? 'text-rose-300' : 'text-ice';
  return (
    <div className="rounded-xl border border-surface-soft bg-surface px-5 py-4 os-shadow">
      <p className="text-xs font-medium text-muted-light">{label}</p>
      <p className={`mt-2 text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${color}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-light">{hint}</p> : null}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-surface-soft px-4 py-6 text-center text-sm text-muted-light">{children}</p>;
}

/** Faixa com a mensagem da última ação (vem na URL: ?ok= ou ?erro=). */
export function Flash({ ok, erro }: { ok?: string; erro?: string }) {
  if (!ok && !erro) return null;
  return (
    <div
      role={erro ? 'alert' : 'status'}
      className={`mb-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm os-shadow ${
        erro ? 'border-rose-400/40 bg-rose-400/10 text-rose-100' : 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100'
      }`}
    >
      {erro ? <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{erro ?? ok}</span>
    </div>
  );
}

export function PageTitle({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-ice md:text-[28px]">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-light">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Tabs({ items, active }: { items: { href: string; label: string; key: string }[]; active: string }) {
  return (
    <nav aria-label="Abas" className="mb-6 flex gap-1 overflow-x-auto border-b border-surface-soft">
      {items.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? 'page' : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
            t.key === active ? 'border-gold text-ice' : 'border-transparent text-muted-light hover:border-surface-soft hover:text-ice'
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-gold text-background os-shadow hover:bg-gold-soft',
    secondary: 'border border-surface-soft bg-surface text-ice os-shadow hover:bg-surface-soft/50',
    ghost: 'text-muted-light hover:bg-surface-soft/50 hover:text-ice',
    danger: 'border border-rose-400/40 bg-surface text-rose-200 hover:bg-rose-400/10',
  }[variant];
  return (
    <button
      {...props}
      className={`inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant = 'secondary' }: { href: string; children: React.ReactNode; variant?: 'primary' | 'secondary' }) {
  const styles =
    variant === 'primary'
      ? 'bg-gold text-background os-shadow hover:bg-gold-soft'
      : 'border border-surface-soft bg-surface text-ice os-shadow hover:bg-surface-soft/50';
  return (
    <Link href={href} className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-sm font-medium transition-colors ${styles}`}>
      {children}
    </Link>
  );
}

/** Aviso quando o banco do OS ainda não foi preparado (migração não aplicada). */
export function SetupNotice() {
  return (
    <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-5 text-sm text-amber-100">
      <p className="font-semibold">O banco do {BRAND.name} ainda não foi preparado neste ambiente.</p>
      <p className="mt-1">
        Rode a migração <code className="rounded bg-background/60 px-1">supabase/migrations/20261210090000_create_os_schema.sql</code> no Supabase
        (SQL Editor) e recarregue a página.
      </p>
    </div>
  );
}

/**
 * Barra de período padrão dos relatórios. `href(params)` monta o link mantendo os outros
 * filtros da página. O período escolhido à mão usa um formulário GET.
 */
export function PeriodBar({
  period,
  href,
  hidden = {},
}: {
  period: { key: string; fromKey: string; toKey: string; label: string };
  href: (p: { p: string; de?: string; ate?: string }) => string;
  hidden?: Record<string, string | undefined>;
}) {
  const items = [
    ['hoje', 'Hoje'],
    ['ontem', 'Ontem'],
    ['semana', 'Semana'],
    ['mes', 'Mês'],
    ['30d', '30d'],
    ['ano', 'Ano'],
  ] as const;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-surface-soft bg-surface p-2 os-shadow">
      <nav aria-label="Período" className="flex flex-wrap gap-1">
        {items.map(([k, l]) => (
          <Link
            key={k}
            href={href({ p: k })}
            aria-current={period.key === k ? 'page' : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              period.key === k ? 'bg-gold text-background' : 'text-muted-light hover:bg-surface-soft/60 hover:text-ice'
            }`}
          >
            {l}
          </Link>
        ))}
      </nav>
      <form method="get" className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
        {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <input type="hidden" name="p" value="custom" />
        <input
          type="date"
          name="de"
          defaultValue={period.fromKey}
          aria-label="De"
          className={`h-9 rounded-lg border px-2 text-sm text-ice outline-none focus:border-gold ${period.key === 'custom' ? 'border-gold/60 bg-gold/5' : 'border-surface-soft bg-background/40'}`}
        />
        <span className="text-xs text-muted">a</span>
        <input
          type="date"
          name="ate"
          defaultValue={period.toKey}
          aria-label="Até"
          className={`h-9 rounded-lg border px-2 text-sm text-ice outline-none focus:border-gold ${period.key === 'custom' ? 'border-gold/60 bg-gold/5' : 'border-surface-soft bg-background/40'}`}
        />
        <button className="h-9 rounded-lg border border-surface-soft px-3 text-sm font-medium text-ice hover:border-gold/50">Aplicar</button>
      </form>
    </div>
  );
}
