import type { Metadata } from 'next';
import Link from 'next/link';
import { actionFollowupDone, actionMergeDuplicates } from '@/app/os/crm-actions';
import { CrmLeadsTable } from '@/components/os/crm/CrmLeadsTable';
import { Button, ButtonLink, Card, Empty, Flash, PageTitle, Tabs } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { findDuplicates } from '@/lib/os/crm';
import { getDb } from '@/lib/os/db';
import { ago, phoneLabel } from '@/lib/os/format';
import { getSettingsSafe } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { dateKeyInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Contatos' };

type Row = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string | null;
  company: string | null;
  next_action: string | null;
  next_action_at: string | null;
  created_at: string;
};

export default async function ContatosPage({ searchParams }: { searchParams: Promise<{ aba?: string; ok?: string; erro?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const tab = sp.aba === 'followups' ? 'followups' : sp.aba === 'duplicados' ? 'duplicados' : 'pessoas';
  const settings = await getSettingsSafe();
  const tz = settings?.timezone ?? 'America/Porto_Velho';

  let rows: Row[] = [];
  if (tab !== 'pessoas') {
    const { data } = await getDb()
      .from('crm_leads')
      .select('id, name, phone, email, source, company, next_action, next_action_at, created_at')
      .order('created_at', { ascending: true })
      .limit(5000);
    rows = (data ?? []) as Row[];
  }
  const dups = tab === 'duplicados' ? findDuplicates(rows) : [];
  const now = new Date();
  const todayKey = dateKeyInZone(now, tz);
  const follow = rows
    .filter((r) => r.next_action || r.next_action_at)
    .sort((a, b) => String(a.next_action_at ?? '9999').localeCompare(String(b.next_action_at ?? '9999')));
  const late = follow.filter((r) => r.next_action_at && dateKeyInZone(new Date(r.next_action_at), tz) < todayKey);
  const today = follow.filter((r) => r.next_action_at && dateKeyInZone(new Date(r.next_action_at), tz) === todayKey);
  const later = follow.filter((r) => !r.next_action_at || dateKeyInZone(new Date(r.next_action_at), tz) > todayKey);

  return (
    <>
      <PageTitle
        title="Contatos"
        description="Todas as pessoas do CRM: busque, edite em lote, acompanhe retornos e junte repetidos."
        actions={
          <>
            <ButtonLink href={osHref(base, '/leads/importar')}>Importar planilha</ButtonLink>
            <ButtonLink href={osHref(base, '/leads')}>Ver quadros</ButtonLink>
          </>
        }
      />
      <Flash ok={sp.ok} erro={sp.erro} />
      <Tabs
        active={tab}
        items={[
          { key: 'pessoas', label: 'Pessoas', href: osHref(base, '/leads/lista') },
          { key: 'followups', label: 'Follow-ups', href: osHref(base, '/leads/lista?aba=followups') },
          { key: 'duplicados', label: 'Duplicados', href: osHref(base, '/leads/lista?aba=duplicados') },
        ]}
      />

      {tab === 'pessoas' ? <CrmLeadsTable base={base} /> : null}

      {tab === 'followups' ? (
        follow.length === 0 ? (
          <Empty>Nenhum retorno marcado. Defina “Próxima ação” e “Quando” na ficha do contato.</Empty>
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            {(
              [
                ['Atrasados', late, 'text-rose-300'],
                ['Hoje', today, 'text-gold'],
                ['Próximos', later, 'text-muted-light'],
              ] as const
            ).map(([title, list, tone]) => (
              <Card key={title} title={`${title} · ${list.length}`}>
                {list.length === 0 ? (
                  <p className="text-sm text-muted-light">Nada aqui.</p>
                ) : (
                  <ul className="divide-y divide-surface-soft">
                    {list.map((r) => (
                      <li key={r.id} className="flex items-start justify-between gap-3 py-2.5">
                        <span className="min-w-0">
                          <Link href={osHref(base, `/leads/${r.id}`)} className="block truncate text-sm font-medium text-ice hover:text-gold">
                            {r.name}
                          </Link>
                          <span className="block truncate text-xs text-muted-light">{r.next_action ?? 'Retorno'}</span>
                          <span className={`block text-xs ${tone}`}>
                            {r.next_action_at
                              ? new Date(r.next_action_at).toLocaleString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                              : 'Sem data'}
                          </span>
                        </span>
                        <form action={actionFollowupDone}>
                          <input type="hidden" name="id" value={r.id} />
                          <Button variant="secondary" className="h-8 px-2.5 text-xs">
                            Feito
                          </Button>
                        </form>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ))}
          </div>
        )
      ) : null}

      {tab === 'duplicados' ? (
        dups.length === 0 ? (
          <Empty>Nenhum contato repetido. A verificação compara telefone (com e sem o 9) e e-mail.</Empty>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-light">
              {dups.length} grupo(s) com o mesmo telefone ou e-mail. Ao juntar, o contato mais antigo fica, recebe os dados que faltavam, as etiquetas, as
              notas, as atividades e as conversas, e os repetidos são apagados.
            </p>
            {dups.map((g) => (
              <Card key={g.items[0].id} title={`Mesmo ${g.reason}`}>
                <form action={actionMergeDuplicates} className="space-y-3">
                  <ul className="divide-y divide-surface-soft">
                    {g.items.map((r, i) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <input type="hidden" name="ids" value={r.id} />
                        <span className="min-w-0">
                          <Link href={osHref(base, `/leads/${r.id}`)} className="text-sm font-medium text-ice hover:text-gold">
                            {r.name}
                          </Link>
                          {i === 0 ? <span className="ml-2 rounded-full bg-gold/10 px-2 py-0.5 text-[11px] font-medium text-gold">fica</span> : null}
                          <span className="block text-xs text-muted-light">
                            {[phoneLabel(r.phone), r.email, r.company, r.source].filter((v) => v && v !== '—').join(' · ') || 'Sem dados'}
                          </span>
                        </span>
                        <span className="text-xs text-muted">criado {ago(r.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm text-ice">
                      <input type="checkbox" name="confirmar" className="h-4 w-4 accent-[var(--color-gold)]" />
                      Confirmo: juntar e apagar os repetidos
                    </label>
                    <Button variant="secondary">Juntar contatos</Button>
                  </div>
                </form>
              </Card>
            ))}
          </div>
        )
      ) : null}
    </>
  );
}
