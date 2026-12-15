// Evolution API (WhatsApp Web, roda em Docker no computador do consultório).
//
// Diferenças em relação à API oficial da Meta:
// * Não há janela de 24h nem modelos aprovados: tudo sai como texto.
// * Não é oficial: o WhatsApp pode banir o número em disparos em massa.
//   Use só para pacientes e contatos que já conversam com o Matheus.
// * O OS fala com o PC por um túnel https (Cloudflare Tunnel ou Tailscale Funnel).
import { timingSafeEqual } from 'crypto';
import type { InboundMessage, StatusUpdate } from './whatsapp';

function env(name: string) {
  const v = process.env[name]?.trim().replace(/^['"]|['"]$/g, '');
  return v ? v : undefined;
}

export function evolutionConfig() {
  const url = env('EVOLUTION_API_URL')?.replace(/\/+$/, '');
  const apiKey = env('EVOLUTION_API_KEY');
  if (!url || !apiKey) return null;
  return { url, apiKey, instance: env('EVOLUTION_INSTANCE') ?? 'matheus', webhookSecret: env('EVOLUTION_WEBHOOK_SECRET') };
}

export function isEvolutionConfigured(): boolean {
  return evolutionConfig() !== null;
}

type EvoResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

async function evo<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<EvoResult<T>> {
  const cfg = evolutionConfig();
  if (!cfg) return { ok: false, status: 0, error: 'evolution_nao_configurada' };
  try {
    const res = await fetch(`${cfg.url}${path}`, {
      method,
      headers: { apikey: cfg.apiKey, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
      cache: 'no-store',
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const msg = (data as { response?: { message?: unknown }; message?: unknown })?.response?.message ?? (data as { message?: unknown })?.message;
      return { ok: false, status: res.status, error: typeof msg === 'string' ? msg : JSON.stringify(msg ?? `evolution_${res.status}`) };
    }
    return { ok: true, data: data as T };
  } catch (error) {
    return { ok: false, status: 0, error: (error as Error).name === 'TimeoutError' ? 'computador_do_whatsapp_nao_respondeu' : (error as Error).message };
  }
}

/** Número no formato que a Evolution espera: só dígitos, com DDI. */
export function toEvolutionNumber(e164: string): string {
  return e164.replace(/\D/g, '');
}

export async function evolutionSendText(
  toE164: string,
  text: string,
): Promise<{ ok: true; externalId: string } | { ok: false; error: string; retryable: boolean }> {
  const cfg = evolutionConfig();
  if (!cfg) return { ok: false, error: 'whatsapp_nao_configurado', retryable: false };
  const r = await evo<{ key?: { id?: string } }>('POST', `/message/sendText/${encodeURIComponent(cfg.instance)}`, {
    number: toEvolutionNumber(toE164),
    text,
    linkPreview: false,
  });
  if (!r.ok) return { ok: false, error: r.error, retryable: r.status === 0 || r.status >= 500 || r.status === 429 };
  const id = r.data?.key?.id;
  if (!id) return { ok: false, error: 'evolution_sem_id', retryable: false };
  return { ok: true, externalId: id };
}

export type EvolutionState = 'open' | 'connecting' | 'close' | 'sem_instancia' | 'offline';

export async function evolutionState(): Promise<{ state: EvolutionState; error?: string }> {
  const cfg = evolutionConfig();
  if (!cfg) return { state: 'offline', error: 'evolution_nao_configurada' };
  const r = await evo<{ instance?: { state?: string } }>('GET', `/instance/connectionState/${encodeURIComponent(cfg.instance)}`);
  if (!r.ok) return r.status === 404 ? { state: 'sem_instancia' } : { state: 'offline', error: r.error };
  const s = r.data?.instance?.state;
  return { state: s === 'open' || s === 'connecting' ? s : 'close' };
}

export const EVOLUTION_EVENTS = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE'];

function webhookConfig(publicUrl: string) {
  const cfg = evolutionConfig();
  return {
    enabled: true,
    url: `${publicUrl.replace(/\/+$/, '')}/api/os/whatsapp/evolution`,
    byEvents: false,
    base64: false,
    events: EVOLUTION_EVENTS,
    headers: cfg?.webhookSecret ? { 'x-os-secret': cfg.webhookSecret } : {},
  };
}

/**
 * Garante a instância e o webhook apontando para o OS, e devolve o QR code
 * (imagem base64) quando o número ainda não está conectado.
 */
export async function evolutionConnect(publicUrl: string): Promise<{ state: EvolutionState; qr?: string; pairingCode?: string; error?: string }> {
  const cfg = evolutionConfig();
  if (!cfg) return { state: 'offline', error: 'evolution_nao_configurada' };
  if (!cfg.webhookSecret) return { state: 'offline', error: 'falta_EVOLUTION_WEBHOOK_SECRET' };

  let current = await evolutionState();
  if (current.state === 'offline') return current;
  if (current.state === 'sem_instancia') {
    const created = await evo<{ qrcode?: { base64?: string; pairingCode?: string } }>('POST', '/instance/create', {
      instanceName: cfg.instance,
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
      groupsIgnore: true,
      alwaysOnline: false,
      readMessages: false,
      syncFullHistory: false,
      webhook: webhookConfig(publicUrl),
    });
    if (!created.ok) return { state: 'offline', error: created.error };
    if (created.data?.qrcode?.base64) return { state: 'connecting', qr: created.data.qrcode.base64, pairingCode: created.data.qrcode.pairingCode };
    current = await evolutionState();
  } else {
    const hook = await evo('POST', `/webhook/set/${encodeURIComponent(cfg.instance)}`, { webhook: webhookConfig(publicUrl) });
    if (!hook.ok) return { state: current.state, error: hook.error };
  }
  if (current.state === 'open') return { state: 'open' };

  // O QR code leva alguns segundos para ficar pronto depois de ligar a instância
  for (let attempt = 0; attempt < 5; attempt++) {
    const qr = await evo<{ base64?: string; pairingCode?: string; instance?: { state?: string } }>(
      'GET',
      `/instance/connect/${encodeURIComponent(cfg.instance)}`,
    );
    if (!qr.ok) return { state: current.state, error: qr.error };
    if (qr.data?.instance?.state === 'open') return { state: 'open' };
    if (qr.data?.base64) return { state: 'connecting', qr: qr.data.base64, pairingCode: qr.data.pairingCode };
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { state: 'connecting', error: 'qr_ainda_nao_ficou_pronto' };
}

export async function evolutionLogout(): Promise<{ ok: boolean; error?: string }> {
  const cfg = evolutionConfig();
  if (!cfg) return { ok: false, error: 'evolution_nao_configurada' };
  const r = await evo('DELETE', `/instance/logout/${encodeURIComponent(cfg.instance)}`);
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** Confere o segredo que a Evolution manda no cabeçalho x-os-secret. */
export function isValidEvolutionSecret(header: string | null): boolean {
  const expected = evolutionConfig()?.webhookSecret;
  if (!expected || !header) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

function jidToE164(jid: string | undefined): string | null {
  if (!jid || !jid.endsWith('@s.whatsapp.net')) return null;
  const digits = jid.split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits.length >= 10 ? `+${digits}` : null;
}

function messageText(message: Record<string, unknown> | undefined): { type: string; text: string } {
  if (!message) return { type: 'unknown', text: '' };
  if (typeof message.conversation === 'string') return { type: 'text', text: message.conversation };
  const ext = message.extendedTextMessage as { text?: string } | undefined;
  if (ext?.text) return { type: 'text', text: ext.text };
  const btn = message.buttonsResponseMessage as { selectedDisplayText?: string } | undefined;
  if (btn?.selectedDisplayText) return { type: 'button', text: btn.selectedDisplayText };
  const list = message.listResponseMessage as { title?: string } | undefined;
  if (list?.title) return { type: 'interactive', text: list.title };
  for (const [key, label] of [
    ['imageMessage', 'image'],
    ['audioMessage', 'audio'],
    ['videoMessage', 'video'],
    ['documentMessage', 'document'],
    ['stickerMessage', 'sticker'],
  ] as const) {
    if (message[key]) {
      const caption = (message[key] as { caption?: string }).caption;
      return { type: label, text: caption ?? '' };
    }
  }
  return { type: 'unknown', text: '' };
}

const STATUS: Record<string, StatusUpdate['status']> = {
  SERVER_ACK: 'sent',
  DELIVERY_ACK: 'delivered',
  READ: 'read',
  PLAYED: 'read',
  ERROR: 'failed',
};

/** Extrai mensagens recebidas e status do payload do webhook da Evolution. */
export function parseEvolutionWebhook(payload: unknown): {
  instance: string | null;
  messages: InboundMessage[];
  statuses: StatusUpdate[];
  connection?: string;
} {
  const p = (payload ?? {}) as { event?: string; instance?: string; data?: unknown };
  const event = String(p.event ?? '').toLowerCase().replace(/_/g, '.');
  const out = { instance: p.instance ?? null, messages: [] as InboundMessage[], statuses: [] as StatusUpdate[] } as ReturnType<typeof parseEvolutionWebhook>;
  const items = Array.isArray(p.data) ? p.data : p.data ? [p.data] : [];

  if (event === 'messages.upsert') {
    for (const raw of items as Record<string, unknown>[]) {
      const key = (raw.key ?? {}) as { id?: string; remoteJid?: string; remoteJidAlt?: string; fromMe?: boolean };
      if (key.fromMe || !key.id) continue;
      const from = jidToE164(key.remoteJid) ?? jidToE164(key.remoteJidAlt);
      if (!from) continue; // grupos, status, canais
      const { type, text } = messageText(raw.message as Record<string, unknown> | undefined);
      const ts = Number(raw.messageTimestamp);
      out.messages.push({
        externalId: key.id,
        from,
        name: typeof raw.pushName === 'string' && raw.pushName ? raw.pushName : null,
        type,
        text,
        timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date(),
      });
    }
  } else if (event === 'messages.update') {
    for (const raw of items as { keyId?: string; fromMe?: boolean; status?: string }[]) {
      const status = raw.status ? STATUS[raw.status] : undefined;
      if (raw.fromMe && raw.keyId && status) out.statuses.push({ externalId: raw.keyId, status });
    }
  } else if (event === 'connection.update') {
    const state = (items[0] as { state?: string } | undefined)?.state;
    if (state) out.connection = state;
  }
  return out;
}

/** Foto do perfil do contato no WhatsApp (link temporário do WhatsApp). */
export async function fetchProfilePicture(e164: string): Promise<string | null> {
  const cfg = evolutionConfig();
  if (!cfg) return null;
  const r = await evo<{ profilePictureUrl?: string | null }>('POST', `/chat/fetchProfilePictureUrl/${cfg.instance}`, { number: toEvolutionNumber(e164) });
  const url = r.ok ? r.data?.profilePictureUrl : null;
  return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
}

/** Baixa a mídia (ex.: áudio) de uma mensagem recebida, pelo ID da mensagem. */
export async function evolutionMediaBase64(messageId: string): Promise<{ base64: string; mimetype: string } | null> {
  const cfg = evolutionConfig();
  if (!cfg) return null;
  const r = await evo<{ base64?: string; mimetype?: string }>('POST', `/chat/getBase64FromMediaMessage/${encodeURIComponent(cfg.instance)}`, {
    message: { key: { id: messageId } },
    convertToMp4: false,
  });
  if (!r.ok || !r.data?.base64) return null;
  return { base64: r.data.base64, mimetype: r.data.mimetype ?? 'audio/ogg' };
}
