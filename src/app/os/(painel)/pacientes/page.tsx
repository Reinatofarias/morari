import type { Metadata } from 'next';
import Link from 'next/link';
import { actionCreatePatient } from '@/app/os/actions';
import { Button, Card, Empty, Flash, inputClass, labelClass, PageTitle, SetupNotice } from '@/components/os/ui';
import { osHref } from '@/lib/os/config';
import { phoneLabel, relativeDay } from '@/lib/os/format';
import { getSettingsSafe, patientsList } from '@/lib/os/queries';
import { FREQUENCY_LABEL, type Frequency } from '@/lib/os/recurrence';
import { requireOsSession } from '@/lib/os/server';
import { timeInZone } from '@/lib/os/time';

export const metadata: Metadata = { title: 'Pacientes' };

const STATUS: Record<string, string> = { ativo: 'Ativo', pausado: 'Pausado', encerrado: 'Encerrado' };

export default async function PacientesPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; status?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  if (!settings) {
    return (
      <>
        <PageTitle title="Pacientes" />
        <SetupNotice />
      </>
    );
  }
  const tz = settings.timezone;
  const all = await patientsList(settings);
  const filter = sp.status ?? 'ativo';
  const list = filter === 'todos' ? all : all.filter((p) => p.status === filter);
  const counts = { ativo: all.filter((p) => p.status === 'ativo').length, pausado: all.filter((p) => p.status === 'pausado').length };

  return (
    <>
      <PageTitle title="Pacientes" description={`${counts.ativo} ativos · ${counts.pausado} pausados`} />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 flex gap-2">
            {[
              ['ativo', 'Ativos'],
              ['pausado', 'Pausados'],
              ['encerrado', 'Encerrados'],
              ['todos', 'Todos'],
            ].map(([k, label]) => (
              <Link
                key={k}
                href={osHref(base, `/pacientes?status=${k}`)}
                className={`rounded-full border px-3 py-1 text-sm ${filter === k ? 'border-gold bg-gold/10 text-ice' : 'border-surface-soft text-muted-light hover:text-ice'}`}
              >
                {label}
              </Link>
            ))}
          </div>
          <div className="overflow-hidden rounded-xl border border-surface-soft bg-surface">
            {list.length === 0 ? (
              <div className="p-5">
                <Empty>Nenhum paciente aqui.</Empty>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-surface-soft text-xs uppercase tracking-wider text-muted-light">
                  <tr>
                    <th className="px-4 py-3 font-medium">Nome</th>
                    <th className="hidden px-4 py-3 font-medium md:table-cell">Frequência</th>
                    <th className="px-4 py-3 font-medium">Próxima sessão</th>
                    <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">No mês</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-soft">
                  {list.map((p) => (
                    <tr key={p.id} className="hover:bg-surface-soft/30">
                      <td className="px-4 py-3">
                        <Link href={osHref(base, `/pacientes/${p.id}`)} className="font-medium text-ice hover:text-gold">
                          {p.name}
                        </Link>
                        <p className="text-xs text-muted-light">
                          {phoneLabel(p.whatsapp)} · {p.modality === 'online' ? 'Online' : 'Presencial'}
                          {p.status !== 'ativo' ? ` · ${STATUS[p.status]}` : ''}
                        </p>
                      </td>
                      <td className="hidden px-4 py-3 text-muted-light md:table-cell">
                        {p.frequency ? FREQUENCY_LABEL[p.frequency as Frequency].split(' (')[0] : <span className="text-amber-200">Definir</span>}
                      </td>
                      <td className="px-4 py-3 text-ice">
                        {p.nextSession ? `${relativeDay(p.nextSession, tz)}, ${timeInZone(new Date(p.nextSession), tz)}` : <span className="text-muted">—</span>}
                      </td>
                      <td className="hidden px-4 py-3 text-right tabular-nums text-ice sm:table-cell">{p.doneThisMonth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <Card title="Novo paciente">
          <form action={actionCreatePatient} className="space-y-3">
            <label className="block space-y-1">
              <span className={labelClass}>Nome</span>
              <input name="name" required className={inputClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>WhatsApp</span>
              <input name="whatsapp" inputMode="tel" placeholder="(69) 99999-9999" className={inputClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>E-mail</span>
              <input name="email" type="email" className={inputClass} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className={labelClass}>Modalidade</span>
                <select name="modality" className={inputClass}>
                  <option value="online">Online</option>
                  <option value="presencial">Presencial</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Atende desde</span>
                <input name="started_on" type="date" className={inputClass} />
              </label>
            </div>
            <label className="flex items-start gap-2 text-sm text-muted-light">
              <input type="checkbox" name="consent" className="mt-1 accent-[var(--color-gold)]" />
              Autorizou receber lembretes e mensagens de agenda pelo WhatsApp
            </label>
            <Button className="w-full">Cadastrar</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
