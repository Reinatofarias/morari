-- Matheus OS: leads por temperatura, chance por etapa, versões do prompt dos agentes,
-- conversa com o Criador e follow-up dinâmico. Pode rodar de novo sem estragar nada.

-- 1) Temperatura do lead (separada da etapa comercial)
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS temperature text NOT NULL DEFAULT 'novo';
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS temperature_changed_at timestamptz;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS probability smallint;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_leads_temperature_check') THEN
    ALTER TABLE public.crm_leads ADD CONSTRAINT crm_leads_temperature_check CHECK (
      temperature IN ('novo', 'curioso', 'engajado', 'decidido', 'indeciso', 'desinteressado', 'atendimento', 'satisfeito', 'frustrado')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_leads_probability_check') THEN
    ALTER TABLE public.crm_leads ADD CONSTRAINT crm_leads_probability_check CHECK (probability IS NULL OR probability BETWEEN 0 AND 100);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS crm_leads_temperature_idx ON public.crm_leads (temperature);

-- 2) Chance de fechamento padrão de cada etapa do funil de negócios
ALTER TABLE public.crm_stages ADD COLUMN IF NOT EXISTS probability smallint;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_stages_probability_check') THEN
    ALTER TABLE public.crm_stages ADD CONSTRAINT crm_stages_probability_check CHECK (probability IS NULL OR probability BETWEEN 0 AND 100);
  END IF;
END $$;
UPDATE public.crm_stages SET probability = 100 WHERE probability IS NULL AND kind = 'won';
UPDATE public.crm_stages SET probability = 0 WHERE probability IS NULL AND kind = 'lost';

-- 3) Histórico de versões do prompt de cada agente
CREATE TABLE IF NOT EXISTS public.os_agent_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agent_slug text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  knowledge text NOT NULL DEFAULT '',
  examples text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'criador', 'restaurado')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_agent_versions_agent_idx ON public.os_agent_versions (agent_slug, created_at DESC);

-- 4) Conversa com o Criador (ajusta o prompt conversando). O rascunho só vale quando alguém salva.
CREATE TABLE IF NOT EXISTS public.os_agent_builder (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agent_slug text NOT NULL,
  role text NOT NULL CHECK (role IN ('usuario', 'criador')),
  content text NOT NULL,
  draft_instructions text,   -- prompt proposto pelo Criador nesta resposta
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_agent_builder_agent_idx ON public.os_agent_builder (agent_slug, created_at);

-- 5) Follow-up: configuração por agente e fila de retornos
ALTER TABLE public.os_agents ADD COLUMN IF NOT EXISTS followup_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.os_agents ADD COLUMN IF NOT EXISTS followup_dynamic boolean NOT NULL DEFAULT false;
ALTER TABLE public.os_agents ADD COLUMN IF NOT EXISTS followup_hours int[] NOT NULL DEFAULT ARRAY[24, 72, 168];
ALTER TABLE public.os_agents ADD COLUMN IF NOT EXISTS followup_guidance text NOT NULL DEFAULT '';
ALTER TABLE public.os_agents ADD COLUMN IF NOT EXISTS followup_from text NOT NULL DEFAULT '09:00';
ALTER TABLE public.os_agents ADD COLUMN IF NOT EXISTS followup_to text NOT NULL DEFAULT '19:00';

CREATE TABLE IF NOT EXISTS public.os_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.os_conversations(id) ON DELETE CASCADE,
  agent_slug text NOT NULL,
  due_at timestamptz NOT NULL,
  step int NOT NULL DEFAULT 1,
  origin text NOT NULL DEFAULT 'automatico' CHECK (origin IN ('automatico', 'agente', 'manual')),
  reason text,
  status text NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado', 'enviado', 'rascunho', 'cancelado', 'falhou')),
  result text,
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_followups_due_idx ON public.os_followups (status, due_at);
-- Um retorno pendente por conversa (evita mensagens repetidas)
CREATE UNIQUE INDEX IF NOT EXISTS os_followups_one_pending ON public.os_followups (conversation_id) WHERE status = 'agendado';

ALTER TABLE public.os_agent_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_agent_builder ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_agent_versions FROM anon, authenticated;
REVOKE ALL ON public.os_agent_builder FROM anon, authenticated;
REVOKE ALL ON public.os_followups FROM anon, authenticated;
