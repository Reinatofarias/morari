-- Matheus OS, fase 6: Central de Inteligência e Inovação.
-- Registro de ferramentas, propostas e ideias para avaliar. Sem dado de paciente.
-- Pode rodar de novo sem estragar nada.
CREATE TABLE IF NOT EXISTS public.os_innovations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  category text,
  link text,
  description text,
  problem text,                       -- problema que resolve
  estimated_cost text,                -- texto livre: "R$ 99/mês", "grátis até 1.000 msgs"
  integrations text,                  -- possibilidades de integração
  complexity text CHECK (complexity IN ('baixa', 'media', 'alta')),
  status text NOT NULL DEFAULT 'recebido'
    CHECK (status IN ('recebido', 'em_analise', 'em_teste', 'aprovado', 'reprovado', 'implementado')),
  technical_opinion text,             -- parecer técnico
  final_decision text,                -- decisão final
  submitted_by text,                  -- quem encaminhou (ex.: Renato, Dulce, Matheus)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_innovations_status_idx ON public.os_innovations (status, updated_at DESC);

DROP TRIGGER IF EXISTS os_innovations_touch ON public.os_innovations;
CREATE TRIGGER os_innovations_touch BEFORE UPDATE ON public.os_innovations
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();

ALTER TABLE public.os_innovations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_innovations FROM anon, authenticated;
