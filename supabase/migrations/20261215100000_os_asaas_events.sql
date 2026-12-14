-- Matheus OS, fase 2b: eventos do Asaas além das cobranças (nota fiscal, transferências,
-- pague contas e antecipações). Pode rodar de novo sem estragar nada.

-- Nota fiscal ligada à cobrança do mês
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS nf_id text;
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS nf_status text;
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS nf_number text;
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS nf_pdf_url text;

-- Registro de tudo que o Asaas avisa (também serve de idempotência: um evento = uma linha)
CREATE TABLE IF NOT EXISTS public.os_asaas_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id text NOT NULL UNIQUE,
  event text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('cobranca', 'nota_fiscal', 'transferencia', 'conta', 'antecipacao', 'outro')),
  object_id text,
  status text,
  value_cents integer,
  summary text NOT NULL,
  alert boolean NOT NULL DEFAULT false,
  invoice_id uuid REFERENCES public.os_invoices(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_asaas_events_recent_idx ON public.os_asaas_events (received_at DESC);

ALTER TABLE public.os_asaas_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_asaas_events FROM anon, authenticated;
