// WhatsApp: Cloud API oficial da Meta ou Evolution API (Docker no PC do consultório).
// Com EVOLUTION_API_URL e EVOLUTION_API_KEY definidas, a Evolution tem prioridade.
//
// Regras do canal:
// * Mensagem livre só dentro da janela de 24h aberta pela última mensagem do contato.
// * Fora da janela, só modelo (template) aprovado pela Meta.
// * Mensagens neutras: nada de conteúdo clínico.
import { createHmac, timingSafeEqual } from 'crypto';
import { evolutionSendText, isEvolutionConfigured } from './evolution';

const GRAPH = 'https://graph.facebook.com/v21.0';

function env(name: string) {
  const v = process.env[name]?.trim().replace(/^['"]|['"]$/g, '');
  return v ? v : undefined;
}

export type WhatsappProvider = 'evolution' | 'meta';

function isMetaConfigured(): boolean {
  return !!env('WHATSAPP_TOKEN') && !!env('WHATSAPP_PHONE_NUMBER_ID');
}

export function whatsappProvider(): WhatsappProvider | null {
  if (isEvolutionConfigured()) return 'evolution';
  if (isMetaConfigured()) return 'meta';
  return null;
}

export function isWhatsappConfigured(): boolean {
  return whatsappProvider() !== null;
}

export function verifyToken(): string | undefined {
  return env('WHATSAPP_VERIFY_TOKEN');
}

/** Confere a assinatura X-Hub-Signature-256 do webhook com o App Secret. */
export function isValidSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = env('WHATSAPP_APP_SECRET');
  if (!secret || !signatureHeader?.startsWith('sha256=')) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`);
  const received = Buffer.from(signatureHeader);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Janela de 24h aberta? */
export function isWindowOpen(lastInboundAt: string | null | undefined, now = new Date()): boolean {
  // A Evolution não tem a regra das 24h da Meta: mensagem livre a qualquer momento
  if (whatsappProvider() === 'evolution') return true;
  if (!lastInboundAt) return false;
  return now.getTime() - new Date(lastInboundAt).getTime() < 24 * 3600000 - 5 * 60000;
}

export type SendResult = { ok: true; externalId: string } | { ok: false; error: string; retryable: boolean };

async function send(payload: Record<string, unknown>): Promise<SendResult> {
  const token = env('WHATSAPP_TOKEN');
  const phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) return { ok: false, error: 'whatsapp_nao_configurado', retryable: false };
  try {
    const res = await fetch(`${GRAPH}/${phoneId}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
    });
    const body = (await res.json()) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !body.messages?.[0]?.id) {
      return { ok: false, error: body.error?.message ?? `whatsapp_${res.status}`, retryable: res.status >= 500 || res.status === 429 };
    }
    return { ok: true, externalId: body.messages[0].id };
  } catch (error) {
    return { ok: false, error: (error as Error).message, retryable: true };
  }
}

export function sendText(toE164: string, text: string): Promise<SendResult> {
  if (whatsappProvider() === 'evolution') return evolutionSendText(toE164, text);
  return send({ to: toE164.replace('+', ''), type: 'text', text: { body: text, preview_url: false } });
}

/** Envia um modelo aprovado. Os parâmetros entram em ordem no corpo do modelo. */
export function sendTemplate(toE164: string, name: string, params: string[], language = 'pt_BR'): Promise<SendResult> {
  if (whatsappProvider() === 'evolution') {
    // Sem modelos na Evolution: envia o mesmo texto já preenchido
    const tpl = Object.values(TEMPLATES).find((t) => t.name === name);
    if (!tpl) return Promise.resolve({ ok: false, error: `modelo_desconhecido_${name}`, retryable: false });
    return evolutionSendText(toE164, fillTemplate(tpl.body, params));
  }
  return send({
    to: toE164.replace('+', ''),
    type: 'template',
    template: {
      name,
      language: { code: language },
      components: params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] : [],
    },
  });
}

// Modelos que precisam ser aprovados na Meta (categoria Utilidade).
// O texto fica aqui para cadastrar igual no Gerenciador do WhatsApp.
export const TEMPLATES = {
  lembrete_sessao: {
    name: 'lembrete_sessao',
    body: 'Olá, {{1}}. Lembrete da sua sessão com o Matheus Morari em {{2}}. Responda SIM para confirmar ou REMARCAR se precisar mudar.',
  },
  proposta_horarios: {
    name: 'proposta_horarios',
    body: 'Olá, {{1}}. Para as sessões de {{2}}, o Matheus tem estes horários: {{3}}. Responda SIM para confirmar todos ou REMARCAR se precisar de outras datas.',
  },
  retomar_contato: {
    name: 'retomar_contato',
    body: 'Olá, {{1}}. Aqui é da equipe do Matheus Morari. Podemos continuar a conversa sobre o seu horário?',
  },
} as const;

/** Troca {{1}}, {{2}}... pelos parâmetros, em ordem. */
export function fillTemplate(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? m);
}

/** Mensagem recebida, já extraída do payload do webhook. */
export type InboundMessage = {
  externalId: string;
  from: string; // E.164
  name: string | null;
  type: string;
  text: string;
  timestamp: Date;
};

export type StatusUpdate = { externalId: string; status: 'sent' | 'delivered' | 'read' | 'failed'; error?: string };

/** Extrai mensagens e atualizações de status do payload da Meta. */
export function parseWebhook(payload: unknown): { messages: InboundMessage[]; statuses: StatusUpdate[] } {
  const messages: InboundMessage[] = [];
  const statuses: StatusUpdate[] = [];
  const entries = (payload as { entry?: unknown[] })?.entry ?? [];
  for (const entry of entries as { changes?: { value?: Record<string, unknown> }[] }[]) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const contacts = (value.contacts as { wa_id: string; profile?: { name?: string } }[]) ?? [];
      for (const m of (value.messages as Record<string, unknown>[]) ?? []) {
        const from = `+${String(m.from)}`;
        const contact = contacts.find((c) => `+${c.wa_id}` === from);
        const type = String(m.type);
        let text = '';
        if (type === 'text') text = String((m.text as { body?: string })?.body ?? '');
        else if (type === 'button') text = String((m.button as { text?: string })?.text ?? '');
        else if (type === 'interactive') {
          const i = m.interactive as { button_reply?: { title?: string }; list_reply?: { title?: string } };
          text = i?.button_reply?.title ?? i?.list_reply?.title ?? '';
        }
        messages.push({
          externalId: String(m.id),
          from,
          name: contact?.profile?.name ?? null,
          type,
          text,
          timestamp: new Date(Number(m.timestamp) * 1000),
        });
      }
      for (const s of (value.statuses as Record<string, unknown>[]) ?? []) {
        const errors = s.errors as { title?: string }[] | undefined;
        statuses.push({
          externalId: String(s.id),
          status: s.status as StatusUpdate['status'],
          error: errors?.[0]?.title,
        });
      }
    }
  }
  return { messages, statuses };
}
