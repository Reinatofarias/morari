import 'server-only';
import { cancelFollowupsOnInbound } from './followup';
// Eventos do Instagram: comentários com palavra-chave e mensagens do Direct.
import { audit, claimWebhookEvent, createTask, getDb, loadSettings } from './db';
import { fillTemplate, igPrivateReply, igPublicReply, igUserProfile, matchRule, type IgComment, type IgMessage, type IgRule } from './instagram';
import { sendPush } from './push';
import { tryAgent, type Conversation } from './secretary';

async function findOrCreateIgConversation(igsid: string, hint: { username?: string | null } = {}): Promise<Conversation> {
  const db = getDb();
  const { data: existing } = await db.from('os_conversations').select('*').eq('channel', 'instagram').eq('external_id', igsid).maybeSingle();
  if (existing) return existing as Conversation;
  const profile = hint.username ? { username: hint.username, name: null, avatar: null } : await igUserProfile(igsid);
  const username = profile.username;
  const { data: lead } = username
    ? await db.from('crm_leads').select('id').eq('instagram', username.toLowerCase()).limit(1).maybeSingle()
    : { data: null };
  const display = profile.name || (username ? `@${username}` : 'Contato do Instagram');
  const { data, error } = await db
    .from('os_conversations')
    .insert({ channel: 'instagram', external_id: igsid, display_name: display, lead_id: lead?.id ?? null })
    .select('*')
    .single();
  if (error) {
    const { data: again } = await db.from('os_conversations').select('*').eq('channel', 'instagram').eq('external_id', igsid).single();
    return again as Conversation;
  }
  if (profile.avatar) await db.from('os_conversations').update({ avatar_url: profile.avatar }).eq('id', data.id);
  return data as Conversation;
}

async function setPreview(conversationId: string, body: string) {
  await getDb().from('os_conversations').update({ last_preview: body.slice(0, 140) }).eq('id', conversationId);
}

/** Cria (ou reaproveita) o lead de quem comentou. */
async function ensureLead(conv: Conversation, username: string | null, rule: IgRule) {
  const db = getDb();
  if (conv.lead_id || conv.patient_id) return;
  const handle = username?.toLowerCase() ?? null;
  let leadId: string | null = null;
  if (handle) {
    const { data } = await db.from('crm_leads').select('id').eq('instagram', handle).limit(1).maybeSingle();
    leadId = data?.id ?? null;
  }
  if (!leadId) {
    const { data: stage } = await db.from('crm_stages').select('id').order('position').limit(1).maybeSingle();
    const { data } = await db
      .from('crm_leads')
      .insert({
        name: handle ? `@${handle}` : 'Contato do Instagram',
        instagram: handle,
        source: 'instagram',
        tags: ['instagram', rule.name].filter(Boolean),
        stage_id: stage?.id ?? null,
        notes: `Comentou no Instagram (regra "${rule.name}") e recebeu a mensagem automática.`,
      })
      .select('id')
      .single();
    leadId = data?.id ?? null;
  }
  if (leadId) {
    await db.from('os_conversations').update({ lead_id: leadId }).eq('id', conv.id);
    await db.from('crm_activities').insert({ lead_id: leadId, type: 'sistema', content: `Comentou no Instagram e recebeu a DM da regra "${rule.name}".` });
  }
}

export async function handleInstagramComment(c: IgComment): Promise<string> {
  if (c.fromId && c.fromId === c.accountId) return 'propria_conta'; // a resposta pública da própria conta também chega aqui
  if (!(await claimWebhookEvent('instagram_comment', c.id))) return 'repetido';
  const db = getDb();
  const { data: rulesData } = await db.from('os_ig_rules').select('*').eq('enabled', true).order('created_at');
  const rule = matchRule((rulesData ?? []) as IgRule[], { text: c.text, mediaId: c.mediaId });
  const base = { comment_id: c.id, media_id: c.mediaId, from_id: c.fromId, username: c.username, text: c.text.slice(0, 500) };
  if (!rule) {
    await db.from('os_ig_comments').insert({ ...base, status: 'sem_regra' });
    return 'sem_regra';
  }

  const dm = fillTemplate(rule.dm_text, c.username);
  const sent = await igPrivateReply(c.id, dm);
  if (!sent.ok) {
    await db.from('os_ig_comments').insert({ ...base, rule_id: rule.id, status: 'falhou', error: sent.error.slice(0, 300) });
    await createTask({ kind: 'falha_envio', title: `Não consegui mandar a DM para @${c.username ?? 'alguém'} no Instagram`, detail: sent.error, dedupeKey: `ig:${c.id}` });
    return 'falhou';
  }
  if (rule.public_reply?.trim()) await igPublicReply(c.id, fillTemplate(rule.public_reply, c.username));
  await db.from('os_ig_comments').insert({ ...base, rule_id: rule.id, status: 'respondido' });
  await db.from('os_ig_rules').update({ matched_count: (rule.matched_count ?? 0) + 1 }).eq('id', rule.id);

  // Conversa no OS: o comentário e a DM que saiu
  if (c.fromId) {
    const conv = await findOrCreateIgConversation(c.fromId, { username: c.username });
    const now = new Date().toISOString();
    await db.from('os_messages').insert([
      { conversation_id: conv.id, direction: 'in', author: 'sistema', body: `💬 Comentou no post: "${c.text.slice(0, 200)}"`, status: 'recebida', created_at: now },
      { conversation_id: conv.id, direction: 'out', author: 'secretaria', body: dm, status: 'enviada', external_id: sent.externalId, created_at: new Date(Date.now() + 1000).toISOString() },
    ]);
    await db.from('os_conversations').update({ last_message_at: now }).eq('id', conv.id);
    await setPreview(conv.id, dm);
    if (rule.create_lead) await ensureLead(conv, c.username, rule);
  }
  await sendPush('mensagens', { title: 'Novo contato pelo Instagram', body: 'Alguém comentou a palavra-chave e recebeu a DM.', url: '/os/conversas', tag: `ig-${c.id}` });
  await audit('secretaria', 'instagram_dm_automatica', 'regra', rule.id);
  return 'respondido';
}

export async function handleInstagramMessage(m: IgMessage): Promise<string> {
  const db = getDb();
  if (m.isEcho) {
    // Mensagem que a própria conta mandou (pelo OS ou pelo celular)
    if (!(await claimWebhookEvent('instagram_echo', m.mid))) return 'repetido';
    const { data: mine } = await db.from('os_messages').select('id').eq('external_id', m.mid).maybeSingle();
    if (mine) return 'ja_registrada';
    const conv = await findOrCreateIgConversation(m.recipientId);
    const body = m.text ?? '[anexo]';
    await db.from('os_messages').insert({ conversation_id: conv.id, direction: 'out', author: 'matheus', body, status: 'enviada', external_id: m.mid, created_at: m.timestamp.toISOString() });
    await db.from('os_conversations').update({ last_message_at: m.timestamp.toISOString(), needs_reply: false }).eq('id', conv.id);
    await setPreview(conv.id, body);
    return 'eco';
  }

  if (!(await claimWebhookEvent('instagram', m.mid))) return 'repetido';
  const conv = await findOrCreateIgConversation(m.senderId);
  const body = m.text ?? (m.attachment ? '[anexo]' : '[mensagem]');
  await db.from('os_messages').insert({
    conversation_id: conv.id,
    direction: 'in',
    author: 'contato',
    body,
    media_type: m.text ? null : 'anexo',
    status: 'recebida',
    external_id: m.mid,
    created_at: m.timestamp.toISOString(),
  });
  const { data: fresh } = await db.from('os_conversations').select('unread_count').eq('id', conv.id).single();
  await db
    .from('os_conversations')
    .update({ last_inbound_at: m.timestamp.toISOString(), last_message_at: m.timestamp.toISOString(), unread_count: (fresh?.unread_count ?? 0) + 1, needs_reply: true })
    .eq('id', conv.id);
  conv.last_inbound_at = m.timestamp.toISOString();
  conv.channel = 'instagram';
  await cancelFollowupsOnInbound(conv.id).catch(() => null);
  await setPreview(conv.id, body);
  await sendPush('mensagens', { title: 'Nova mensagem no Instagram', body: 'Toque para abrir Conversas.', url: `/os/conversas?c=${conv.id}`, tag: `conversa-${conv.id}` });

  const settings = await loadSettings(db);
  if (!conv.secretary_enabled || !m.text) return 'registrada';
  const handled = await tryAgent(conv, m.text, settings);
  return handled ? 'agente' : 'registrada';
}
