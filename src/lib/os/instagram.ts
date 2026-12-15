import 'server-only';
// Instagram pela API oficial da Meta.
//
// * Apps novos usam o login unificado (graph.facebook.com) com token de usuário do sistema
//   do portfólio empresarial (BM), que não vence. Tokens do login do Instagram (começam com "IG",
//   graph.instagram.com) também funcionam e são renovados pela rotina (duram 60 dias).
// * O token é colado uma vez em Configurações → Integrações e fica cifrado no banco.
// * O webhook confere a assinatura X-Hub-Signature-256 com INSTAGRAM_APP_SECRET.
// * Comentário com palavra-chave → uma resposta privada (DM) por comentário, regra da Meta.
// * DMs: o OS só responde dentro de 24h da última mensagem da pessoa.
import { createHmac, timingSafeEqual } from 'crypto';
import { decryptClinical, encryptClinical } from './clinical-crypto';
import { getDb } from './db';

const API_VERSION = 'v27.0';
export type IgHost = 'graph.facebook.com' | 'graph.instagram.com';

/** Tokens do login do Instagram começam com "IG"; os demais são da Meta (login unificado). */
export function hostForToken(token: string): IgHost {
  return token.startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com';
}

export function instagramAppSecret(): string | null {
  return process.env.INSTAGRAM_APP_SECRET?.trim() || null;
}

export function instagramVerifyToken(): string | null {
  return process.env.INSTAGRAM_VERIFY_TOKEN?.trim() || null;
}

/** Confere a assinatura do webhook (sha256=HMAC do corpo com o App Secret). */
export function verifyInstagramSignature(rawBody: string, header: string | null, secret = instagramAppSecret()): boolean {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`);
  const got = Buffer.from(header);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

// ---------------------------------------------------------------------------
// Conta conectada
// ---------------------------------------------------------------------------
export type InstagramAccount = { igUserId: string; username: string | null; token: string; expiresAt: string | null; host: IgHost };

export async function getInstagramAccount(): Promise<InstagramAccount | null> {
  const { data, error } = await getDb().from('os_instagram_account').select('*').eq('id', 1).maybeSingle();
  if (error || !data) return null;
  try {
    return {
      igUserId: data.ig_user_id,
      username: data.username,
      token: decryptClinical<string>(data.token_enc),
      expiresAt: data.token_expires_at,
      host: data.api_host === 'graph.instagram.com' ? 'graph.instagram.com' : 'graph.facebook.com',
    };
  } catch {
    return null;
  }
}

export async function instagramStatus() {
  const { data, error } = await getDb().from('os_instagram_account').select('ig_user_id, username, token_expires_at, connected_at, refreshed_at').eq('id', 1).maybeSingle();
  return {
    tableReady: !error,
    connected: Boolean(data),
    username: (data?.username as string | null) ?? null,
    expiresAt: (data?.token_expires_at as string | null) ?? null,
    appSecret: Boolean(instagramAppSecret()),
    verifyToken: instagramVerifyToken(),
  };
}

async function igFetch(host: IgHost, path: string, token: string, init: RequestInit = {}) {
  const url = path.startsWith('http') ? path : `https://${host}/${API_VERSION}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (json.error as { message?: string; code?: number } | undefined) ?? {};
    throw new Error(`instagram_${res.status}: ${err.message ?? 'erro'}`.slice(0, 300));
  }
  return json;
}

/**
 * Conecta a conta com o token colado em Configurações.
 * Login unificado: token de usuário do sistema do BM (não vence) e o ID da conta do Instagram,
 * descoberto sozinho quando possível. Login do Instagram (apps antigos): token "IG...", 60 dias.
 */
export async function connectInstagram(rawToken: string, rawAccountId = ''): Promise<{ username: string | null }> {
  const token = rawToken.trim();
  if (token.length < 40) throw new Error('Esse token parece incompleto.');
  const host = hostForToken(token);
  let igUserId = rawAccountId.replace(/\D/g, '');
  let username: string | null = null;
  let finalToken = token;
  let expiresAt: string | null = null;

  if (host === 'graph.instagram.com') {
    const me = await igFetch(host, '/me?fields=user_id,username', token);
    igUserId = String(me.user_id ?? me.id ?? '');
    username = (me.username as string) ?? null;
    expiresAt = new Date(Date.now() + 55 * 86400000).toISOString();
    try {
      const r = await igFetch(host, `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, token);
      if (typeof r.access_token === 'string') {
        finalToken = r.access_token;
        if (typeof r.expires_in === 'number') expiresAt = new Date(Date.now() + r.expires_in * 1000).toISOString();
      }
    } catch {
      /* token novo demais para renovar: fica o original */
    }
  } else {
    if (!igUserId) {
      try {
        const r = await igFetch(host, '/me/assigned_instagram_accounts?fields=id,username', token);
        const first = Array.isArray(r.data) ? (r.data[0] as { id?: string; username?: string } | undefined) : undefined;
        igUserId = first?.id ? String(first.id) : '';
        username = first?.username ?? null;
      } catch {
        /* sem descoberta automática: pede o ID */
      }
    }
    if (!igUserId) throw new Error('Não achei a conta do Instagram por este token. Cole também o ID da conta do Instagram (no BM: Contas → Contas do Instagram).');
    const acc = await igFetch(host, `/${igUserId}?fields=id,username`, token);
    username = (acc.username as string) ?? username;
  }
  if (!igUserId) throw new Error('A Meta não devolveu o ID da conta.');

  // Inscreve a conta nos webhooks do app (comments e messages precisam estar marcados no painel)
  await igFetch(host, `/${host === 'graph.instagram.com' ? 'me' : igUserId}/subscribed_apps?subscribed_fields=comments,messages`, token, { method: 'POST' });

  const { error } = await getDb()
    .from('os_instagram_account')
    .upsert({ id: 1, ig_user_id: igUserId, username, token_enc: encryptClinical(finalToken), api_host: host, token_expires_at: expiresAt, connected_at: new Date().toISOString() });
  if (error) throw new Error(`Não consegui salvar a conexão (${error.message}). O SQL do Instagram já rodou?`);
  return { username };
}

export async function disconnectInstagram() {
  await getDb().from('os_instagram_account').delete().eq('id', 1);
}

/** Renova o token quando faltam menos de 20 dias. Chamado pela rotina. */
export async function refreshInstagramTokenIfDue(now = new Date()): Promise<string> {
  const acc = await getInstagramAccount();
  if (!acc) return 'nao_conectado';
  if (acc.host !== 'graph.instagram.com' || !acc.expiresAt) return 'nao_vence';
  if (acc.expiresAt && new Date(acc.expiresAt).getTime() - now.getTime() > 20 * 86400000) return 'em_dia';
  const r = await igFetch(acc.host, `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(acc.token)}`, acc.token);
  if (typeof r.access_token !== 'string') return 'sem_token_novo';
  const expiresAt = new Date(now.getTime() + (typeof r.expires_in === 'number' ? r.expires_in : 60 * 86400) * 1000).toISOString();
  await getDb()
    .from('os_instagram_account')
    .update({ token_enc: encryptClinical(r.access_token), token_expires_at: expiresAt, refreshed_at: now.toISOString() })
    .eq('id', 1);
  return 'renovado';
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------
type SendResult = { ok: true; externalId: string | null } | { ok: false; error: string };

async function withAccount<T>(fn: (acc: InstagramAccount) => Promise<T>): Promise<T | { ok: false; error: string }> {
  const acc = await getInstagramAccount();
  if (!acc) return { ok: false, error: 'O Instagram não está conectado.' };
  return fn(acc);
}

/** DM para quem já falou com a conta (janela de 24h). */
export async function igSendText(recipientId: string, text: string): Promise<SendResult> {
  return withAccount(async (acc) => {
    try {
      const r = await igFetch(acc.host, `/${acc.igUserId}/messages`, acc.token, { method: 'POST', body: JSON.stringify({ recipient: { id: recipientId }, message: { text: text.slice(0, 990) } }) });
      return { ok: true as const, externalId: (r.message_id as string) ?? null };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }) as Promise<SendResult>;
}

/** Resposta privada a um comentário (uma por comentário, até 7 dias depois). */
export async function igPrivateReply(commentId: string, text: string): Promise<SendResult> {
  return withAccount(async (acc) => {
    try {
      const r = await igFetch(acc.host, `/${acc.igUserId}/messages`, acc.token, { method: 'POST', body: JSON.stringify({ recipient: { comment_id: commentId }, message: { text: text.slice(0, 990) } }) });
      return { ok: true as const, externalId: (r.message_id as string) ?? null };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }) as Promise<SendResult>;
}

/** Resposta pública embaixo do comentário. */
export async function igPublicReply(commentId: string, text: string): Promise<SendResult> {
  return withAccount(async (acc) => {
    try {
      const r = await igFetch(acc.host, `/${commentId}/replies?message=${encodeURIComponent(text.slice(0, 300))}`, acc.token, { method: 'POST' });
      return { ok: true as const, externalId: (r.id as string) ?? null };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }) as Promise<SendResult>;
}

/** Nome de usuário de quem mandou DM (API de perfil). Opcional. */
export async function igUserProfile(igsid: string): Promise<{ username: string | null; name: string | null; avatar: string | null }> {
  const acc = await getInstagramAccount();
  if (!acc) return { username: null, name: null, avatar: null };
  try {
    const r = await igFetch(acc.host, `/${encodeURIComponent(igsid)}?fields=username,name,profile_pic`, acc.token);
    const pic = typeof r.profile_pic === 'string' && r.profile_pic.startsWith('https://') ? r.profile_pic : null;
    return { username: (r.username as string) ?? null, name: (r.name as string) ?? null, avatar: pic };
  } catch {
    return { username: null, name: null, avatar: null };
  }
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------
export type IgComment = { id: string; text: string; fromId: string | null; username: string | null; mediaId: string | null; accountId: string };
export type IgMessage = { mid: string; senderId: string; recipientId: string; text: string | null; isEcho: boolean; timestamp: Date; attachment: boolean };

/** Lê o corpo do webhook nos dois formatos da Meta (entry.field/value e entry.changes[]). */
export function parseInstagramWebhook(payload: unknown): { comments: IgComment[]; messages: IgMessage[] } {
  const comments: IgComment[] = [];
  const messages: IgMessage[] = [];
  const p = payload as { object?: string; entry?: unknown[] };
  if (!p || p.object !== 'instagram' || !Array.isArray(p.entry)) return { comments, messages };
  for (const raw of p.entry) {
    const e = raw as { id?: string; field?: string; value?: unknown; changes?: { field?: string; value?: unknown }[]; messaging?: unknown[] };
    const accountId = String(e.id ?? '');
    const changes = [...(e.field ? [{ field: e.field, value: e.value }] : []), ...(Array.isArray(e.changes) ? e.changes : [])];
    for (const c of changes) {
      if (c.field !== 'comments' || !c.value) continue;
      const v = c.value as { id?: string; comment_id?: string; text?: string; from?: { id?: string; username?: string }; media?: { id?: string } };
      const id = v.id ?? v.comment_id;
      if (!id) continue;
      comments.push({ id: String(id), text: String(v.text ?? ''), fromId: v.from?.id ? String(v.from.id) : null, username: v.from?.username ?? null, mediaId: v.media?.id ? String(v.media.id) : null, accountId });
    }
    for (const m of Array.isArray(e.messaging) ? e.messaging : []) {
      const x = m as { sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number | string; message?: { mid?: string; text?: string; is_echo?: boolean; attachments?: unknown[]; is_deleted?: boolean } };
      if (!x.message?.mid || !x.sender?.id || x.message.is_deleted) continue;
      const ts = Number(x.timestamp);
      messages.push({
        mid: x.message.mid,
        senderId: String(x.sender.id),
        recipientId: String(x.recipient?.id ?? ''),
        text: x.message.text ?? null,
        isEcho: Boolean(x.message.is_echo),
        timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts) : new Date(),
        attachment: Array.isArray(x.message.attachments) && x.message.attachments.length > 0,
      });
    }
  }
  return { comments, messages };
}

// ---------------------------------------------------------------------------
// Regras de palavra-chave
// ---------------------------------------------------------------------------
export type IgRule = { id: string; name: string; keywords: string[]; media_id: string | null; dm_text: string; public_reply: string | null; create_lead: boolean; enabled: boolean; matched_count: number };

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9#@ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Primeira regra ligada cuja palavra-chave aparece no comentário (palavra inteira, sem acento). */
export function matchRule(rules: IgRule[], comment: { text: string; mediaId: string | null }): IgRule | null {
  const text = ` ${normalizeText(comment.text)} `;
  for (const r of rules) {
    if (!r.enabled) continue;
    if (r.media_id && r.media_id !== comment.mediaId) continue;
    const hit = r.keywords.some((k) => {
      const kw = normalizeText(k);
      return kw && text.includes(` ${kw} `);
    });
    if (hit) return r;
  }
  return null;
}

/** Troca {nome} pelo @ da pessoa. */
export function fillTemplate(tpl: string, username: string | null): string {
  return tpl.replace(/\{nome\}/gi, username ? `@${username}` : '').replace(/\s{2,}/g, ' ').replace(/\s+([!?,.])/g, '$1').trim();
}
