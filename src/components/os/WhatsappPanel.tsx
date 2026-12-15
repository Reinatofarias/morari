import { actionEvolutionLogout } from '@/app/os/whatsapp-actions';
import { Button, ButtonLink, Card } from '@/components/os/ui';
import { evolutionConnect, evolutionState, type EvolutionState } from '@/lib/os/evolution';
import { osHref } from '@/lib/os/config';
import { SITE_URL } from '@/lib/constants';

const LABEL: Record<EvolutionState, string> = {
  open: 'Conectado',
  connecting: 'Aguardando leitura do QR code',
  close: 'Desconectado',
  sem_instancia: 'Ainda não conectado',
  offline: 'O computador do WhatsApp não respondeu',
};

const ERRORS: Record<string, string> = {
  computador_do_whatsapp_nao_respondeu: 'O computador do consultório não respondeu. Confira se ele está ligado e se o Docker está aberto.',
  qr_ainda_nao_ficou_pronto: 'O QR code ainda está sendo gerado. Clique em Conectar WhatsApp de novo em alguns segundos.',
  falta_EVOLUTION_WEBHOOK_SECRET: 'Falta a variável EVOLUTION_WEBHOOK_SECRET no Vercel.',
};

/** Conexão do WhatsApp pela Evolution API (QR code), dentro de Configurações. */
export async function WhatsappPanel({ base, connect }: { base: '' | '/os'; connect: boolean }) {
  const publicUrl = process.env.OS_PUBLIC_URL?.trim() || SITE_URL;
  const result = connect ? await evolutionConnect(publicUrl) : await evolutionState();
  const state = result.state;
  const qr = 'qr' in result && typeof result.qr === 'string' ? result.qr : undefined;
  const error = result.error ? ERRORS[result.error] ?? result.error : null;
  const ok = state === 'open';

  return (
    <Card title="WhatsApp do consultório">
      <div className="flex items-center gap-2 text-sm">
        <span className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-400' : state === 'offline' ? 'bg-rose-400' : 'bg-amber-400'}`} />
        <span className="text-ice">{LABEL[state]}</span>
        <span className="text-xs text-muted">· Evolution API</span>
      </div>
      {error ? <p className="mt-2 text-xs text-rose-300">{error}</p> : null}

      {qr ? (
        <div className="mt-4 space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR code para conectar o WhatsApp" className="mx-auto h-56 w-56 rounded-lg bg-white p-2" />
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-light">
            <li>No celular do consultório, abra o WhatsApp.</li>
            <li>Toque em Configurações, depois em Aparelhos conectados e em Conectar um aparelho.</li>
            <li>Aponte a câmera para o QR code. Ele vale por cerca de 40 segundos.</li>
          </ol>
          <div className="flex gap-2">
            <ButtonLink href={`${osHref(base, '/configuracoes')}?whatsapp=conectar`}>Gerar outro QR code</ButtonLink>
            <ButtonLink href={osHref(base, '/configuracoes')}>Já li, conferir</ButtonLink>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {!ok ? (
            <ButtonLink variant="primary" href={`${osHref(base, '/configuracoes')}?whatsapp=conectar`}>
              Conectar WhatsApp
            </ButtonLink>
          ) : (
            <form action={actionEvolutionLogout}>
              <Button variant="secondary">Desconectar número</Button>
            </form>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-muted">
        Use este número só com pacientes e contatos que já falam com o consultório. Disparos em massa podem fazer o WhatsApp bloquear o número.
      </p>
    </Card>
  );
}
