import Link from 'next/link';

/** Bloco fixo de uma tela do OS: título, conteúdo e, se houver, um link de ação. */
export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <section className="rounded-xl border border-surface-soft bg-surface p-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-ice">{title}</h2>
        {action ? (
          <Link href={action.href} className="text-sm text-gold hover:underline">
            {action.label}
          </Link>
        ) : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Mensagem literal para quando não há nada a mostrar. */
export function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="text-base text-muted-light">{children}</p>;
}

/** Cabeçalho de tela: título e uma frase do que ela faz. */
export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-8">
      <h1 className="font-display text-3xl text-ice">{title}</h1>
      {description ? <p className="mt-2 text-base text-muted-light">{description}</p> : null}
    </header>
  );
}

/** Aviso de módulo que chega numa fase seguinte. */
export function ComingSoon({ phase, children }: { phase: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-surface-soft p-6">
      <p className="text-xs uppercase tracking-[0.2em] text-gold">{phase}</p>
      <div className="mt-2 text-base text-muted-light">{children}</div>
    </div>
  );
}
