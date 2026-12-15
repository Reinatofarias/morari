'use client';

import { BRAND } from '@/lib/os/brand';
import { useEffect, useState } from 'react';
import { Bell, BellOff, Download, Share, Smartphone } from 'lucide-react';
import { actionPushStatus, actionPushSubscribe, actionPushTest, actionPushTopics, actionPushUnsubscribe } from '@/app/os/push-actions';
import { Button, Card } from '@/components/os/ui';

type Topic = { id: string; label: string };
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(ua: string) {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Computador Windows';
  return 'Aparelho';
}

export function AppInstallCard({ base, vapidKey, topics }: { base: '' | '/os'; vapidKey: string | null; topics: Topic[] }) {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [supported, setSupported] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>(topics.map((t) => t.id));
  const [permission, setPermission] = useState<NotificationPermission | 'indisponivel'>('default');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    // Lido depois da montagem: no servidor não existe navigator.
    const readEnv = setTimeout(() => {
      const ua = navigator.userAgent;
      setIos(/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1));
      setStandalone(matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
      setSupported('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
      setPermission('Notification' in window ? Notification.permission : 'indisponivel');
    }, 0);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/os/sw.js', { scope: base || '/', updateViaCache: 'none' })
        .then(async (reg) => {
          const sub = await reg.pushManager?.getSubscription();
          if (!sub) return;
          const st = await actionPushStatus(sub.endpoint);
          if (st.subscribed) {
            setEndpoint(sub.endpoint);
            setChosen(st.topics);
          }
        })
        .catch(() => setSupported(false));
    }
    return () => {
      clearTimeout(readEnv);
      window.removeEventListener('beforeinstallprompt', onPrompt);
    };
  }, [base]);

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    if (outcome === 'accepted') setMsg(`App instalado. Procure o ícone do ${BRAND.name} na tela inicial.`);
    setInstallEvent(null);
  }

  async function enable() {
    if (!vapidKey) return;
    setBusy(true);
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setMsg('As notificações foram bloqueadas. Libere nas configurações do navegador ou do celular e tente de novo.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) }));
      const r = await actionPushSubscribe(JSON.parse(JSON.stringify(sub)), deviceLabel(navigator.userAgent), navigator.userAgent, chosen);
      if (!r.ok) {
        setMsg(r.error ?? 'Não foi possível ativar.');
        return;
      }
      setEndpoint(sub.endpoint);
      const t = await actionPushTest(sub.endpoint);
      setMsg(t.ok ? 'Pronto. Enviamos uma notificação de teste para este aparelho.' : 'Ativado. Se o teste não chegar, confira se o aparelho permite notificações do app.');
    } catch {
      setMsg('Não foi possível ativar neste navegador.');
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!endpoint) return;
    setBusy(true);
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    await actionPushUnsubscribe(endpoint);
    setEndpoint(null);
    setBusy(false);
    setMsg('Notificações desligadas neste aparelho.');
  }

  async function test() {
    if (!endpoint) return;
    setBusy(true);
    const t = await actionPushTest(endpoint);
    setBusy(false);
    setMsg(t.ok ? 'Teste enviado.' : 'O teste não foi entregue. Desative e ative de novo.');
  }

  async function toggle(id: string) {
    const next = chosen.includes(id) ? chosen.filter((t) => t !== id) : [...chosen, id];
    setChosen(next);
    if (endpoint) await actionPushTopics(endpoint, next);
  }

  return (
    <Card title="App no celular e notificações">
      <div className="space-y-5 text-sm">
        {/* Instalação */}
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium text-ice">Instalar o {BRAND.name}</p>
            {standalone ? (
              <p className="text-muted-light">Você já está usando o app instalado.</p>
            ) : installEvent ? (
              <>
                <p className="text-muted-light">Coloca o OS na tela inicial, com ícone próprio e sem a barra do navegador.</p>
                <Button type="button" onClick={install}>
                  <Download className="h-4 w-4" aria-hidden /> Instalar app
                </Button>
              </>
            ) : ios ? (
              <ol className="list-decimal space-y-1 pl-4 text-muted-light">
                <li>Abra esta página no <strong className="text-ice">Safari</strong>.</li>
                <li>
                  Toque em <Share className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Compartilhar" /> <strong className="text-ice">Compartilhar</strong>.
                </li>
                <li>
                  Escolha <strong className="text-ice">Adicionar à Tela de Início</strong> e depois <strong className="text-ice">Adicionar</strong>.
                </li>
                <li>Abra o app pelo ícone novo e volte aqui para ativar as notificações.</li>
              </ol>
            ) : (
              <p className="text-muted-light">
                No Android, abra no <strong className="text-ice">Chrome</strong>, toque no menu <strong className="text-ice">⋮</strong> e escolha{' '}
                <strong className="text-ice">Instalar app</strong> (ou <strong className="text-ice">Adicionar à tela inicial</strong>). No computador, use o ícone de
                instalar na barra de endereço.
              </p>
            )}
          </div>
        </div>

        {/* Notificações */}
        <div className="flex items-start gap-3 border-t border-surface-soft pt-5">
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          <div className="min-w-0 flex-1 space-y-3">
            <p className="font-medium text-ice">Notificações neste aparelho</p>
            {!vapidKey ? (
              <p className="text-muted-light">As notificações ainda não foram configuradas no servidor.</p>
            ) : !supported ? (
              <p className="text-muted-light">
                {ios && !standalone
                  ? 'No iPhone, as notificações só funcionam com o app instalado na Tela de Início (iOS 16.4 ou mais novo). Instale primeiro, seguindo os passos acima.'
                  : 'Este navegador não aceita notificações. Use o Chrome, o Edge ou o app instalado.'}
              </p>
            ) : (
              <>
                <p className="text-muted-light">
                  Os avisos aparecem com texto neutro, sem nome de paciente nem conteúdo de mensagem, porque podem aparecer na tela bloqueada.
                </p>
                <fieldset className="space-y-2">
                  <legend className="sr-only">Quais avisos receber</legend>
                  {topics.map((t) => (
                    <label key={t.id} className="flex cursor-pointer items-center gap-2 text-ice">
                      <input type="checkbox" className="h-4 w-4 accent-[var(--color-gold)]" checked={chosen.includes(t.id)} onChange={() => toggle(t.id)} />
                      {t.label}
                    </label>
                  ))}
                </fieldset>
                <div className="flex flex-wrap gap-2">
                  {endpoint ? (
                    <>
                      <Button type="button" variant="secondary" onClick={test} disabled={busy}>
                        <Bell className="h-4 w-4" aria-hidden /> Enviar teste
                      </Button>
                      <Button type="button" variant="ghost" onClick={disable} disabled={busy}>
                        <BellOff className="h-4 w-4" aria-hidden /> Desativar
                      </Button>
                    </>
                  ) : (
                    <Button type="button" onClick={enable} disabled={busy || permission === 'denied'}>
                      <Bell className="h-4 w-4" aria-hidden /> Ativar notificações
                    </Button>
                  )}
                </div>
                {permission === 'denied' && !endpoint && (
                  <p className="text-amber-300">As notificações estão bloqueadas para este site. Libere nas configurações do navegador e recarregue a página.</p>
                )}
              </>
            )}
            {msg && (
              <p role="status" className="text-muted-light">
                {msg}
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
