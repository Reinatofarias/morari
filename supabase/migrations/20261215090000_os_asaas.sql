-- Matheus OS, fase 2: pacote de sessões e cobrança pelo Asaas.
-- Pode rodar de novo sem estragar nada.

-- Dados de cobrança do paciente (o Asaas exige CPF ou CNPJ para emitir)
ALTER TABLE public.os_patients ADD COLUMN IF NOT EXISTS cpf_cnpj text;

-- Forma de cobrança "pacote": amount_cents = preço do pacote, sessions_included = sessões do pacote
ALTER TABLE public.os_prices DROP CONSTRAINT IF EXISTS os_prices_billing_mode_check;
ALTER TABLE public.os_prices ADD CONSTRAINT os_prices_billing_mode_check
  CHECK (billing_mode IN ('avulso', 'assinatura', 'pacote'));
ALTER TABLE public.os_prices DROP CONSTRAINT IF EXISTS os_prices_pacote_size_check;
ALTER TABLE public.os_prices ADD CONSTRAINT os_prices_pacote_size_check
  CHECK (billing_mode <> 'pacote' OR coalesce(sessions_included, 0) > 0);

-- Cobrança: situação "vencida" (inadimplência) e dados do Asaas
ALTER TABLE public.os_invoices DROP CONSTRAINT IF EXISTS os_invoices_status_check;
ALTER TABLE public.os_invoices ADD CONSTRAINT os_invoices_status_check
  CHECK (status IN ('aprovada', 'enviada', 'paga', 'vencida', 'cancelada'));
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS billing_mode text;
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS asaas_payment_id text;
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS asaas_status text;          -- PENDING, RECEIVED, OVERDUE...
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS asaas_environment text;     -- sandbox ou producao
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS asaas_emitting_at timestamptz; -- trava contra emissão dupla
ALTER TABLE public.os_invoices ADD COLUMN IF NOT EXISTS asaas_error text;
CREATE UNIQUE INDEX IF NOT EXISTS os_invoices_asaas_payment_key ON public.os_invoices (asaas_payment_id)
  WHERE asaas_payment_id IS NOT NULL;

-- Preenche a forma de cobrança das cobranças antigas a partir da memória de cálculo
UPDATE public.os_invoices SET billing_mode = breakdown->>'billingMode'
WHERE billing_mode IS NULL AND breakdown ? 'billingMode';
