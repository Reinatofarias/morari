-- Matheus OS: agentes de IA no WhatsApp (motor: API oficial da OpenAI) e Conversas no estilo WhatsApp.
-- Os agentes ficam desligados até a chave OPENAI_API_KEY existir e alguém ligar em Configurações.
-- Pode rodar de novo sem estragar nada.

CREATE TABLE IF NOT EXISTS public.os_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9_-]{2,40}$'),
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('secretaria', 'recepcao', 'prospeccao', 'assistente')),
  enabled boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'assistido' CHECK (mode IN ('assistido', 'automatico')),
  model text NOT NULL DEFAULT 'gpt-6.2-sol',
  serve_patients boolean NOT NULL DEFAULT false,
  serve_leads boolean NOT NULL DEFAULT false,
  serve_unknown boolean NOT NULL DEFAULT false,
  instructions text NOT NULL DEFAULT '',     -- jeito de atender (prompt)
  knowledge text NOT NULL DEFAULT '',        -- informações do consultório: valores, endereço, modalidades, FAQ
  tools text[] NOT NULL DEFAULT ARRAY[]::text[],
  handoff_keywords text[] NOT NULL DEFAULT ARRAY[]::text[],
  max_auto_replies int NOT NULL DEFAULT 8 CHECK (max_auto_replies BETWEEN 1 AND 50),
  human_pause_hours int NOT NULL DEFAULT 12 CHECK (human_pause_hours BETWEEN 0 AND 168),
  examples text NOT NULL DEFAULT '',          -- exemplos de boas respostas (aprendidos nas correções)
  active_days int[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6],  -- 0 = domingo
  active_from text NOT NULL DEFAULT '00:00' CHECK (active_from ~ '^[0-2][0-9]:[0-5][0-9]$'),
  active_to text NOT NULL DEFAULT '23:59' CHECK (active_to ~ '^[0-2][0-9]:[0-5][0-9]$'),
  api_key_env text CHECK (api_key_env IS NULL OR api_key_env ~ '^OPENAI_API_KEY[A-Z0-9_]*$'), -- chave própria (nome da variável no Vercel)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS os_agents_touch ON public.os_agents;
CREATE TRIGGER os_agents_touch BEFORE UPDATE ON public.os_agents
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();

-- Registro de cada vez que um agente rodou (monitoramento e custo). Sem texto da conversa.
CREATE TABLE IF NOT EXISTS public.os_agent_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agent_slug text NOT NULL,
  conversation_id uuid REFERENCES public.os_conversations(id) ON DELETE SET NULL,
  model text,
  outcome text NOT NULL CHECK (outcome IN ('respondeu', 'rascunho', 'transferiu', 'silencio', 'erro')),
  tools_used text[] NOT NULL DEFAULT ARRAY[]::text[],
  input_tokens int,
  output_tokens int,
  latency_ms int,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_agent_runs_created_idx ON public.os_agent_runs (created_at DESC);

-- Conversas: quem está atendendo, etiquetas, fixar, arquivar e foto do contato
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS agent_slug text;
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS human_until timestamptz;      -- agente pausado enquanto um humano conduz
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS agent_replies int NOT NULL DEFAULT 0;
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT ARRAY[]::text[];
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.os_conversations ADD COLUMN IF NOT EXISTS last_preview text;           -- trecho da última mensagem para a lista

ALTER TABLE public.os_messages ADD COLUMN IF NOT EXISTS agent_slug text;

-- Assistente no WhatsApp pessoal do profissional
ALTER TABLE public.os_settings ADD COLUMN IF NOT EXISTS assistant_daily_summary_at text
  CHECK (assistant_daily_summary_at IS NULL OR assistant_daily_summary_at ~ '^[0-2][0-9]:[0-5][0-9]$');  -- ex.: 07:00; vazio = sem resumo
ALTER TABLE public.os_settings ADD COLUMN IF NOT EXISTS assistant_alerts boolean NOT NULL DEFAULT true;
ALTER TABLE public.os_settings ADD COLUMN IF NOT EXISTS transcribe_patient_audio boolean NOT NULL DEFAULT false;

-- Agentes iniciais (desligados). Não sobrescreve o que já foi editado.
INSERT INTO public.os_agents (slug, name, role, serve_patients, serve_leads, serve_unknown, tools, handoff_keywords, instructions, knowledge)
VALUES
  ('secretaria', 'Secretária', 'secretaria', true, false, false,
   ARRAY['ver_sessoes', 'ver_horarios', 'pedir_agendamento', 'transferir'],
   ARRAY['falar com o matheus', 'humano', 'atendente', 'reclamação'],
   E'QUEM VOCÊ É\nA secretária do consultório de psicologia. Atende pacientes pelo WhatsApp.\n\nOBJETIVO\nManter a agenda organizada: confirmar, remarcar, marcar e tirar dúvidas administrativas.\n\nTOM\nHumano, acolhedor e profissional. Mensagens curtas, sem formalidade excessiva.\n\nPODE\nInformar valores, formas de pagamento, como funcionam as sessões, consultar e oferecer horários reais.\n\nNÃO PODE\nDar orientação clínica, opinar sobre sintomas, prometer algo que não está nas informações do consultório.\n\nQUANDO PASSAR PARA A EQUIPE\nAssunto clínico, reclamação, pedido de humano, pagamento com problema ou qualquer dúvida que você não saiba responder.',
   'Preencha aqui: valores, duração da sessão, modalidades (online/presencial), endereço, formas de pagamento, política de cancelamento.'),
  ('recepcao', 'Recepção', 'recepcao', false, false, true,
   ARRAY['ver_horarios', 'pedir_agendamento', 'transferir'],
   ARRAY['humano', 'atendente', 'urgente'],
   E'QUEM VOCÊ É\nA recepção do consultório. Atende quem escreve pela primeira vez.\n\nOBJETIVO\nEntender com gentileza o que a pessoa procura (terapia para si, para outra pessoa, parceria, outro assunto), explicar como funciona o atendimento e, se ela quiser, marcar a primeira conversa.\n\nTOM\nAcolhedor e claro. Uma pergunta por vez.\n\nNÃO PODE\nFazer triagem clínica, pedir detalhes do sofrimento da pessoa ou dar orientação.\n\nQUANDO PASSAR PARA A EQUIPE\nParcerias, imprensa, empresas, pedidos de humano ou qualquer coisa fora de atendimento.',
   'Preencha aqui: para quem é o atendimento, como funciona a primeira conversa, valores que podem ser informados.'),
  ('prospeccao', 'Prospecção', 'prospeccao', false, true, false,
   ARRAY['ver_horarios', 'pedir_agendamento', 'transferir'],
   ARRAY['valor', 'preço', 'proposta', 'contrato', 'humano'],
   E'QUEM VOCÊ É\nResponsável pelo primeiro contato com leads (pessoas interessadas) pelo WhatsApp.\n\nOBJETIVO\nEntender o que a pessoa procura e convidar para uma conversa. Quando houver interesse real, passar para a equipe.\n\nTOM\nCordial, objetivo, sem pressão de venda.\n\nNÃO PODE\nInventar dados, referências ou promessas. Insistir depois de um não.\n\nQUANDO PASSAR PARA A EQUIPE\nQuando a pessoa quiser marcar, pedir proposta ou condições, ou pedir para falar com alguém. Se pedir para parar, agradeça e encerre.',
   'Preencha aqui: público que você atende, diferenciais, como funciona a primeira conversa.'),
  ('assistente', 'Assistente do Matheus', 'assistente', false, false, false,
   ARRAY['ver_horarios', 'transferir'],
   ARRAY[]::text[],
   E'QUEM VOCÊ É\nO assistente interno do profissional. Só conversa com ele, pelo número cadastrado em Configurações.\n\nOBJETIVO\nEntender pedidos em linguagem livre (bloquear agenda, ver horários livres, saber quem ainda não marcou) e executar com confirmação.',
   '')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.os_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_agent_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_agents FROM anon, authenticated;
REVOKE ALL ON public.os_agent_runs FROM anon, authenticated;
