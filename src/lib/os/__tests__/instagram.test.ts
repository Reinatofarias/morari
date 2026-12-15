import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';
import { fillTemplate, hostForToken, matchRule, parseInstagramWebhook, verifyInstagramSignature, type IgRule } from '../instagram';
import { parseInboundLead } from '../leads-inbound';

const rule = (over: Partial<IgRule> = {}): IgRule => ({
  id: 'r1',
  name: 'Guia',
  keywords: ['guia', 'eu quero'],
  media_id: null,
  dm_text: 'Oi {nome}!',
  public_reply: null,
  create_lead: true,
  enabled: true,
  matched_count: 0,
  ...over,
});

describe('instagram', () => {
  it('confere a assinatura do webhook', () => {
    const body = '{"object":"instagram"}';
    const sig = `sha256=${createHmac('sha256', 's3gredo').update(body).digest('hex')}`;
    expect(verifyInstagramSignature(body, sig, 's3gredo')).toBe(true);
    expect(verifyInstagramSignature(body + ' ', sig, 's3gredo')).toBe(false);
    expect(verifyInstagramSignature(body, null, 's3gredo')).toBe(false);
    expect(verifyInstagramSignature(body, sig, null)).toBe(false);
  });

  it('lê comentários nos dois formatos e mensagens', () => {
    const r = parseInstagramWebhook({
      object: 'instagram',
      entry: [
        { id: '17', time: 1, field: 'comments', value: { id: 'c1', text: 'Quero o GUIA!', from: { id: 'u1', username: 'ana' }, media: { id: 'm1' } } },
        { id: '17', time: 1, changes: [{ field: 'comments', value: { comment_id: 'c2', text: 'oi', from: { id: 'u2' }, media: { id: 'm2' } } }] },
        {
          id: '17',
          time: 1,
          messaging: [
            { sender: { id: 'u3' }, recipient: { id: '17' }, timestamp: 1700000000000, message: { mid: 'mid1', text: 'Olá' } },
            { sender: { id: '17' }, recipient: { id: 'u3' }, timestamp: 1700000000000, message: { mid: 'mid2', text: 'Oi', is_echo: true } },
          ],
        },
      ],
    });
    expect(r.comments.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(r.comments[0]).toMatchObject({ username: 'ana', mediaId: 'm1', accountId: '17' });
    expect(r.messages).toHaveLength(2);
    expect(r.messages[1].isEcho).toBe(true);
    expect(parseInstagramWebhook({ object: 'page', entry: [] }).comments).toEqual([]);
  });

  it('acha a regra pela palavra inteira, sem acento e respeitando o post', () => {
    expect(matchRule([rule()], { text: 'Quero o GUIA!!', mediaId: 'x' })?.id).toBe('r1');
    expect(matchRule([rule()], { text: 'Eu  QUERO sim', mediaId: 'x' })?.id).toBe('r1');
    expect(matchRule([rule()], { text: 'guiado', mediaId: 'x' })).toBeNull();
    expect(matchRule([rule({ keywords: ['ansiedade'] })], { text: 'Ansiedáde', mediaId: 'x' })?.id).toBe('r1');
    expect(matchRule([rule({ media_id: 'm1' })], { text: 'guia', mediaId: 'm2' })).toBeNull();
    expect(matchRule([rule({ enabled: false })], { text: 'guia', mediaId: 'x' })).toBeNull();
  });

  it('escolhe o servidor pelo tipo de token', () => {
    expect(hostForToken('IGAAabc')).toBe('graph.instagram.com');
    expect(hostForToken('EAAGabc')).toBe('graph.facebook.com');
  });

  it('preenche {nome}', () => {
    expect(fillTemplate('Oi {nome}! Tudo bem?', 'ana')).toBe('Oi @ana! Tudo bem?');
    expect(fillTemplate('Oi {nome}! Tudo bem?', null)).toBe('Oi! Tudo bem?');
  });
});

describe('entrada de leads', () => {
  it('entende o formato do Waalaxy e de formulários', () => {
    const l = parseInboundLead({
      prospect: { firstName: 'Ana', lastName: 'Lima', linkedinUrl: 'https://www.linkedin.com/in/ana-lima/?utm=1', company: 'ACME', occupation: 'RH', email: 'ANA@ACME.COM' },
    });
    expect(l).toMatchObject({ name: 'Ana Lima', email: 'ana@acme.com', company: 'ACME', job_title: 'RH', linkedin_url: 'https://www.linkedin.com/in/ana-lima' });
    expect(parseInboundLead({ nome: 'João', telefone: '(69) 99999-0000', instagram: '@Joao.Psi' })).toMatchObject({ name: 'João', instagram: 'joao.psi' });
    expect(parseInboundLead({})).toBeNull();
    expect(parseInboundLead('texto')).toBeNull();
  });
});
