-- Fase 4: IA clínica.
-- Princípios:
-- * Conteúdo clínico sempre criptografado pelo servidor (AES-256-GCM) antes de chegar ao banco.
--   O banco guarda só texto cifrado (content_enc); sem a chave CLINICAL_DATA_KEY ninguém lê.
-- * Nada é processado por IA sem consentimento registrado do paciente.
-- * Todo acesso ao prontuário fica registrado (os_clinical_access).
-- * Registros não somem junto com o paciente (retenção mínima de 5 anos, CFP 001/2009).
-- * Ideias de conteúdo não têm nenhum vínculo com pacientes.
-- Idempotente: pode rodar mais de uma vez.

CREATE TABLE IF NOT EXISTS public.os_clinical_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.os_patients(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('gravacao', 'processamento_ia', 'conteudo_anonimizado')),
  granted boolean NOT NULL,
  method text NOT NULL DEFAULT 'termo_assinado' CHECK (method IN ('termo_assinado', 'verbal_registrado', 'digital')),
  document_version text,
  notes text,
  recorded_by text NOT NULL DEFAULT 'matheus',
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Histórico: cada mudança é uma linha nova; vale a mais recente de cada tipo.
CREATE INDEX IF NOT EXISTS os_clinical_consents_patient_idx ON public.os_clinical_consents (patient_id, kind, created_at DESC);

CREATE TABLE IF NOT EXISTS public.os_clinical_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.os_patients(id) ON DELETE RESTRICT,
  session_id uuid REFERENCES public.os_sessions(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('nota', 'registro_sessao', 'analise_evolucao')),
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'aprovado', 'descartado')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ia')),
  content_enc text NOT NULL,             -- JSON cifrado (v1:iv:tag:dados, base64)
  themes text[] NOT NULL DEFAULT '{}',   -- temas genéricos (ex.: "ansiedade"), sem dados pessoais
  ai_model text,
  record_date date NOT NULL DEFAULT current_date,
  approved_at timestamptz,
  keep_until date NOT NULL DEFAULT (current_date + interval '5 years')::date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'aprovado' OR approved_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS os_clinical_records_patient_idx ON public.os_clinical_records (patient_id, record_date DESC);

CREATE TABLE IF NOT EXISTS public.os_clinical_access (
  id bigserial PRIMARY KEY,
  patient_id uuid,
  record_id uuid,
  action text NOT NULL,                  -- ver_prontuario, criar, aprovar, descartar, ia_resumo, ia_evolucao...
  actor text NOT NULL DEFAULT 'matheus',
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_clinical_access_patient_idx ON public.os_clinical_access (patient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.os_clinical_tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  category text,                         -- técnica, exercício, escala, psicoeducação, material
  approach text,                         -- TCC, ACT, sistêmica...
  themes text[] NOT NULL DEFAULT '{}',
  description text,
  how_to text,
  reference text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.os_content_ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  format text NOT NULL CHECK (format IN ('reels', 'carrossel', 'roteiro', 'faq', 'educativo')),
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  body text,
  themes text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'ideia' CHECK (status IN ('ideia', 'aprovada', 'publicada', 'descartada')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS os_clinical_records_touch ON public.os_clinical_records;
CREATE TRIGGER os_clinical_records_touch BEFORE UPDATE ON public.os_clinical_records
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();
DROP TRIGGER IF EXISTS os_clinical_tools_touch ON public.os_clinical_tools;
CREATE TRIGGER os_clinical_tools_touch BEFORE UPDATE ON public.os_clinical_tools
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();
DROP TRIGGER IF EXISTS os_content_ideas_touch ON public.os_content_ideas;
CREATE TRIGGER os_content_ideas_touch BEFORE UPDATE ON public.os_content_ideas
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();

-- O registro de acessos só recebe linhas novas: não dá para editar nem apagar.
CREATE OR REPLACE FUNCTION public.os_clinical_access_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'os_clinical_access é somente inclusão';
END $$;
DROP TRIGGER IF EXISTS os_clinical_access_lock ON public.os_clinical_access;
CREATE TRIGGER os_clinical_access_lock BEFORE UPDATE OR DELETE ON public.os_clinical_access
  FOR EACH ROW EXECUTE FUNCTION public.os_clinical_access_append_only();

ALTER TABLE public.os_clinical_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_clinical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_clinical_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_clinical_tools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_content_ideas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_clinical_consents, public.os_clinical_records, public.os_clinical_access,
  public.os_clinical_tools, public.os_content_ideas FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.os_clinical_access_id_seq FROM anon, authenticated;
