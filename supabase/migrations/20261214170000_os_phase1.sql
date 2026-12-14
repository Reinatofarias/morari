-- Matheus OS, fase 1: frequência mensal no plano de atendimento.
-- Pode rodar de novo sem estragar nada.
ALTER TABLE public.os_care_plans DROP CONSTRAINT IF EXISTS os_care_plans_frequency_check;
ALTER TABLE public.os_care_plans ADD CONSTRAINT os_care_plans_frequency_check
  CHECK (frequency IN ('semanal', 'quinzenal', '2x_mes', '4x_mes', 'mensal', 'avulso'));
