-- Matheus OS: notificações no celular (Web Push).
-- Cada aparelho que ativa as notificações vira uma linha. Sem dado de paciente.
-- Pode rodar de novo sem estragar nada.
CREATE TABLE IF NOT EXISTS public.os_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  label text,                                   -- "iPhone", "Android", "Computador"
  user_agent text,
  topics text[] NOT NULL DEFAULT ARRAY['tarefas', 'mensagens', 'sessoes', 'financeiro', 'leads'],
  failures int NOT NULL DEFAULT 0,
  last_ok_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Evita mandar o mesmo aviso duas vezes (ex.: lembrete de sessão a cada rodada do cron).
CREATE TABLE IF NOT EXISTS public.os_push_log (
  key text PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS os_push_subscriptions_touch ON public.os_push_subscriptions;
CREATE TRIGGER os_push_subscriptions_touch BEFORE UPDATE ON public.os_push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();

ALTER TABLE public.os_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_push_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_push_subscriptions FROM anon, authenticated;
REVOKE ALL ON public.os_push_log FROM anon, authenticated;
