import type { Metadata } from 'next';
import { actionSaveSettings, actionSaveWorkHours, actionSyncNow } from '@/app/os/actions';
import { Button, Card, Flash, inputClass, labelClass, PageTitle, SetupNotice } from '@/components/os/ui';
import { WEEKDAY_NAMES } from '@/lib/os/format';
import { isGoogleConfigured } from '@/lib/os/google';
import { getSettingsSafe, syncStatus, workHoursSafe } from '@/lib/os/queries';
import { requireOsSession } from '@/lib/os/server';
import { WhatsappPanel } from '@/components/os/WhatsappPanel';
import { AppInstallCard } from '@/components/os/AppInstallCard';
import Link from 'next/link';
import { osHref } from '@/lib/os/config';
import { isOpenAIConfigured } from '@/lib/os/agents';
import { PUSH_TOPICS, vapidPublicKey } from '@/lib/os/push';
import { isEvolutionConfigured } from '@/lib/os/evolution';
import { isWhatsappConfigured, whatsappProvider } from '@/lib/os/whatsapp';

export const metadata: Metadata = { title: 'Configurações' };

const ZONE_LABEL: Record<string, string> = {
  'America/Porto_Velho': 'Rondônia (UTC-4)',
  'America/Sao_Paulo': 'Brasília (UTC-3)',
};

const MODES = [
  { value: 'assistido', label: 'Assistida', hint: 'A secretária prepara a resposta e você aprova em Hoje antes de enviar. Recomendado para começar.' },
  { value: 'automatico', label: 'Automática', hint: 'Confirmações, remarcações e lembretes saem sozinhos. Crises e casos fora do fluxo sempre vêm para você.' },
  { value: 'desligado', label: 'Desligada', hint: 'Nada é respondido. As mensagens só chegam em Conversas.' },
];

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; whatsapp?: string }> }) {
  const base = await requireOsSession();
  const sp = await searchParams;
  const settings = await getSettingsSafe();
  if (!settings) {
    return (
      <>
        <PageTitle title="Configurações" />
        <SetupNotice />
      </>
    );
  }
  const [hours, syncs, google] = await Promise.all([workHoursSafe(), syncStatus(), isGoogleConfigured().catch(() => false)]);
  const whatsapp = isWhatsappConfigured();
  const byDay = (wd: number) =>
    hours
      .filter((h) => h.weekday === wd)
      .map((h) => `${h.start}-${h.end}`)
      .join(', ');

  return (
    <>
      <PageTitle title="Configurações" description={`Fuso do consultório: ${ZONE_LABEL[settings.timezone] ?? settings.timezone}`} />
      <Flash ok={sp.ok} erro={sp.erro} />

      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <ShortcutTile
          href={osHref(base, '/configuracoes/agentes')}
          title="Agentes de IA"
          detail={isOpenAIConfigured() ? 'Motor OpenAI conectado. Ensine e ligue cada agente.' : 'Prontos para ligar quando a chave OPENAI_API_KEY entrar no Vercel.'}
          ok={isOpenAIConfigured()}
        />
        <ShortcutTile
          href={osHref(base, '/configuracoes/integracoes')}
          title="Instagram e integrações"
          detail="Comentário vira DM, Direct em Conversas e leads do Waalaxy e do n8n."
        />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card title="Secretária e agenda">
            <form action={actionSaveSettings} className="space-y-4">
              <fieldset className="space-y-2">
                <legend className={labelClass}>Modo da secretária</legend>
                {MODES.map((m) => (
                  <label key={m.value} className="flex items-start gap-3 rounded-lg border border-surface-soft p-3 has-[:checked]:border-gold/60 has-[:checked]:bg-gold/5">
                    <input type="radio" name="secretary_mode" value={m.value} defaultChecked={settings.secretaryMode === m.value} className="mt-1 accent-[var(--color-gold)]" />
                    <span>
                      <span className="block text-sm font-medium text-ice">{m.label}</span>
                      <span className="block text-xs text-muted-light">{m.hint}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="block space-y-1">
                <span className={labelClass}>Seu WhatsApp pessoal</span>
                <input name="matheus_whatsapp" defaultValue={settings.matheusWhatsapp ?? ''} placeholder="(69) 99999-9999" className={inputClass} />
                <span className="block text-xs text-muted">Mensagens desse número viram comandos, ex.: “bloqueia sexta à tarde”. Avisos urgentes também vão para ele.</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Num name="session_minutes" label="Duração da sessão (min)" value={settings.sessionMinutes} />
                <Num name="buffer_minutes" label="Intervalo entre sessões (min)" value={settings.bufferMinutes} />
                <Num name="min_notice_hours" label="Antecedência mínima (h)" value={settings.minNoticeHours} />
                <Num name="booking_horizon_days" label="Agenda aberta por (dias)" value={settings.bookingHorizonDays} />
                <Num name="proposal_valid_hours" label="Proposta vale por (h)" value={settings.proposalValidHours} />
                <Num name="reminder_hours_before" label="Lembrete antes (h)" value={settings.reminderHoursBefore} />
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-light">
                <input type="checkbox" name="public_booking_enabled" defaultChecked={settings.publicBookingEnabled} className="accent-[var(--color-gold)]" />
                Link público de agendamento ativo
              </label>
              <Button className="w-full">Salvar</Button>
            </form>
          </Card>
          <Card title="Mensagem de crise">
            <p className="whitespace-pre-wrap text-sm text-muted-light">{settings.crisisMessage}</p>
            <p className="mt-2 text-xs text-muted">Enviada automaticamente em qualquer modo quando alguém escreve algo que indica risco. Você recebe uma pendência urgente.</p>
          </Card>
        </div>

        <div className="space-y-5">
          <AppInstallCard base={base} vapidKey={vapidPublicKey()} topics={PUSH_TOPICS.map((t) => ({ id: t.id, label: t.label }))} />
          <Card title="Horários de atendimento">
            <form action={actionSaveWorkHours} className="space-y-2">
              {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                <label key={wd} className="grid grid-cols-[90px_1fr] items-center gap-3">
                  <span className="text-sm text-ice">{WEEKDAY_NAMES[wd]}</span>
                  <input name={`wd_${wd}`} defaultValue={byDay(wd)} placeholder="Sem atendimento" className={inputClass} />
                </label>
              ))}
              <p className="pt-1 text-xs text-muted">Formato: 08:00-12:00, 14:00-19:00. Deixe vazio nos dias sem atendimento.</p>
              <Button variant="secondary" className="w-full">
                Salvar horários
              </Button>
            </form>
          </Card>
          <Card title="Conexões">
            <ul className="space-y-3 text-sm">
              <Integration name="Google Agenda" ok={google} detail={google ? `${syncs.length} agenda(s) acompanhada(s)` : 'Conectar pela agenda antiga em /admin'} />
              <Integration
                name={whatsappProvider() === 'evolution' ? 'WhatsApp (Evolution, no PC do consultório)' : 'WhatsApp Cloud API'}
                ok={whatsapp}
                detail={whatsapp ? 'Configurado no servidor' : 'Faltam as variáveis EVOLUTION_* (ou WHATSAPP_*) no Vercel'}
              />
            </ul>
            {google ? (
              <form action={actionSyncNow} className="mt-4">
                <Button variant="secondary" className="w-full">
                  Sincronizar Google agora
                </Button>
              </form>
            ) : null}
          </Card>
          {isEvolutionConfigured() ? <WhatsappPanel base={base} connect={sp.whatsapp === 'conectar'} /> : null}
        </div>
      </div>
    </>
  );
}

function Num({ name, label, value }: { name: string; label: string; value: number }) {
  return (
    <label className="block space-y-1">
      <span className={labelClass}>{label}</span>
      <input type="number" min={0} name={name} defaultValue={value} className={inputClass} />
    </label>
  );
}

function ShortcutTile({ href, title, detail, ok }: { href: string; title: string; detail: string; ok?: boolean }) {
  return (
    <Link
      href={href}
      className="group flex items-center justify-between gap-4 rounded-xl border border-surface-soft bg-surface px-5 py-4 os-shadow transition hover:border-gold/50"
    >
      <span>
        <span className="flex items-center gap-2 text-sm font-semibold text-ice">
          {title}
          {ok !== undefined ? <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-emerald-400' : 'bg-muted'}`} /> : null}
        </span>
        <span className="mt-0.5 block text-xs text-muted-light">{detail}</span>
      </span>
      <span aria-hidden className="text-muted-light transition group-hover:translate-x-0.5 group-hover:text-gold">→</span>
    </Link>
  );
}

function Integration({ name, ok, detail }: { name: string; ok: boolean; detail: string }) {
  return (
    <li className="flex items-start gap-3">
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${ok ? 'bg-emerald-400' : 'bg-muted'}`} />
      <span>
        <span className="block text-ice">{name}</span>
        <span className="block text-xs text-muted-light">{detail}</span>
      </span>
    </li>
  );
}
