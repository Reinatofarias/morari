import 'server-only';
// Transcrição de áudios do WhatsApp com a API oficial da OpenAI, em 2 passos:
// 1. gpt-transcribe, avisado de que é português do Brasil e com vocabulário do consultório;
// 2. revisão do texto: corrige erros de transcrição e de português sem mudar o sentido.
// Áudios do profissional são sempre transcritos; de pacientes, só se a opção estiver ligada.
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, transcribe } from 'ai';
import { apiKeyFor, listAgents } from './agents';
import { getDb } from './db';
import { evolutionMediaBase64 } from './evolution';

const BASE_VOCAB = ['sessão', 'remarcar', 'bloquear', 'agenda', 'paciente', 'Meet', 'Pix', 'quinzenal', 'semanal', 'psicoterapia'];

async function vocabulary(): Promise<string[]> {
  const { data } = await getDb().from('os_patients').select('name').eq('status', 'ativo').limit(80);
  const names = new Set<string>();
  for (const p of data ?? []) {
    const first = p.name.split(' ')[0];
    if (first && first.length > 2) names.add(first);
  }
  return [...BASE_VOCAB, ...names].slice(0, 100);
}

async function openaiKey(): Promise<string | null> {
  const agents = await listAgents();
  const assistant = agents?.find((a) => a.role === 'assistente');
  return assistant ? apiKeyFor(assistant) : process.env.OPENAI_API_KEY?.trim() || null;
}

/** Transcreve o áudio de uma mensagem do WhatsApp. Devolve null se não for possível. */
export async function transcribeWhatsappAudio(messageId: string, opts: { context: 'profissional' | 'paciente' }): Promise<string | null> {
  const key = await openaiKey();
  if (!key) return null;
  const media = await evolutionMediaBase64(messageId);
  if (!media) return null;
  try {
    const openai = createOpenAI({ apiKey: key });
    const keywords = await vocabulary();
    const raw = await transcribe({
      model: openai.transcription('gpt-transcribe'),
      audio: media.base64,
      providerOptions: {
        openai: {
          languages: ['pt'],
          keywords,
          prompt:
            opts.context === 'profissional'
              ? 'Psicólogo dando instruções curtas para a agenda do consultório pelo WhatsApp (bloquear horários, remarcar, consultar pacientes).'
              : 'Paciente falando com a secretária de um consultório de psicologia pelo WhatsApp.',
        },
      },
    });
    const text = raw.text?.trim();
    if (!text) return null;
    // Revisão: corrige o que o reconhecimento de voz errou, sem inventar
    const fixed = await generateText({
      model: openai('gpt-6.1-terra'),
      system:
        'Você revisa transcrições de áudio em português do Brasil. Corrija palavras mal reconhecidas, pontuação e erros de português, ' +
        'mantendo exatamente o sentido, as datas, os horários e os nomes. Não resuma, não acrescente nada, não responda à mensagem. ' +
        `Nomes que podem aparecer: ${keywords.join(', ')}. Devolva só o texto corrigido.`,
      prompt: text,
      maxOutputTokens: 800,
      providerOptions: { openai: { store: false } },
    });
    return fixed.text.trim() || text;
  } catch (error) {
    console.error('[os-transcricao] falhou', (error as Error).message);
    return null;
  }
}
