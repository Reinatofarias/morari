import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidEvolutionSecret, parseEvolutionWebhook, toEvolutionNumber } from '@/lib/os/evolution';
import { fillTemplate, isWindowOpen, sendTemplate, TEMPLATES, whatsappProvider } from '@/lib/os/whatsapp';

describe('Evolution: webhook', () => {
  it('extrai mensagem de texto recebida', () => {
    const r = parseEvolutionWebhook({
      event: 'messages.upsert',
      instance: 'matheus',
      data: {
        key: { id: 'ABC', remoteJid: '5569999990000@s.whatsapp.net', fromMe: false },
        pushName: 'Ana',
        message: { conversation: 'Quero remarcar' },
        messageTimestamp: 1797270000,
      },
    });
    expect(r.instance).toBe('matheus');
    expect(r.messages).toEqual([
      { externalId: 'ABC', from: '+5569999990000', name: 'Ana', type: 'text', text: 'Quero remarcar', timestamp: new Date(1797270000 * 1000) },
    ]);
  });

  it('usa o número alternativo quando o contato vem como @lid', () => {
    const r = parseEvolutionWebhook({
      event: 'MESSAGES_UPSERT',
      data: { key: { id: 'X', remoteJid: '123@lid', remoteJidAlt: '5585988887777@s.whatsapp.net' }, message: { extendedTextMessage: { text: 'oi' } } },
    });
    expect(r.messages[0].from).toBe('+5585988887777');
  });

  it('ignora mensagens enviadas pelo próprio número, grupos e status', () => {
    const r = parseEvolutionWebhook({
      event: 'messages.upsert',
      data: [
        { key: { id: '1', remoteJid: '5569999990000@s.whatsapp.net', fromMe: true }, message: { conversation: 'x' } },
        { key: { id: '2', remoteJid: '1203630@g.us' }, message: { conversation: 'x' } },
        { key: { id: '3', remoteJid: 'status@broadcast' }, message: { conversation: 'x' } },
      ],
    });
    expect(r.messages).toHaveLength(0);
  });

  it('marca áudio como mídia', () => {
    const r = parseEvolutionWebhook({
      event: 'messages.upsert',
      data: { key: { id: 'A', remoteJid: '5569999990000@s.whatsapp.net' }, message: { audioMessage: {} } },
    });
    expect(r.messages[0]).toMatchObject({ type: 'audio', text: '' });
  });

  it('traduz status de entrega das mensagens enviadas', () => {
    const r = parseEvolutionWebhook({
      event: 'messages.update',
      data: [
        { keyId: 'M1', fromMe: true, status: 'DELIVERY_ACK' },
        { keyId: 'M2', fromMe: true, status: 'READ' },
        { keyId: 'M3', fromMe: false, status: 'READ' },
      ],
    });
    expect(r.statuses).toEqual([
      { externalId: 'M1', status: 'delivered' },
      { externalId: 'M2', status: 'read' },
    ]);
  });

  it('formata número só com dígitos', () => {
    expect(toEvolutionNumber('+55 (69) 99999-0000')).toBe('5569999990000');
  });
});

describe('Evolution: configuração e envio', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.EVOLUTION_API_URL = 'https://whats.exemplo.com/';
    process.env.EVOLUTION_API_KEY = 'chave';
    process.env.EVOLUTION_WEBHOOK_SECRET = 'segredo-123';
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  it('tem prioridade sobre a Meta e não tem janela de 24h', () => {
    process.env.WHATSAPP_TOKEN = 't';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'p';
    expect(whatsappProvider()).toBe('evolution');
    expect(isWindowOpen(null)).toBe(true);
  });

  it('confere o segredo do webhook', () => {
    expect(isValidEvolutionSecret('segredo-123')).toBe(true);
    expect(isValidEvolutionSecret('errado')).toBe(false);
    expect(isValidEvolutionSecret(null)).toBe(false);
  });

  it('envia modelo como texto preenchido', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ key: { id: 'OUT1' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await sendTemplate('+5569999990000', 'lembrete_sessao', ['Ana', 'terça, 10:00']);
    expect(r).toEqual({ ok: true, externalId: 'OUT1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://whats.exemplo.com/message/sendText/matheus');
    expect(init.headers.apikey).toBe('chave');
    expect(JSON.parse(init.body)).toMatchObject({
      number: '5569999990000',
      text: fillTemplate(TEMPLATES.lembrete_sessao.body, ['Ana', 'terça, 10:00']),
    });
    expect(JSON.parse(init.body).text).toContain('Olá, Ana.');
  });
});
