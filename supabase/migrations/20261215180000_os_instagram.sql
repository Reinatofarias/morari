-- Instagram (API oficial: login unificado da Meta, ou login do Instagram em apps antigos) e entrada de leads por webhook.
-- Idempotente: pode rodar mais de uma vez.

-- Conta conectada (uma por instalação). O token fica cifrado (AES-256-GCM no servidor).
CREATE TABLE IF NOT EXISTS public.os_instagram_account (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ig_user_id text NOT NULL,
  username text,
  token_enc text NOT NULL,
  api_host text NOT NULL DEFAULT 'graph.facebook.com' CHECK (api_host IN ('graph.facebook.com', 'graph.instagram.com')),
  token_expires_at timestamptz,             -- vazio = não vence (token de usuário do sistema)
  connected_at timestamptz NOT NULL DEFAULT now(),
  refreshed_at timestamptz
);

-- Regras de palavra-chave: comentário no post -> DM automática
CREATE TABLE IF NOT EXISTS public.os_ig_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  keywords text[] NOT NULL DEFAULT '{}',
  media_id text,                                   -- vazio = qualquer post
  dm_text text NOT NULL CHECK (char_length(dm_text) BETWEEN 1 AND 900),
  public_reply text CHECK (public_reply IS NULL OR char_length(public_reply) <= 300),
  create_lead boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT true,
  matched_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Registro dos comentários tratados (evita responder duas vezes)
CREATE TABLE IF NOT EXISTS public.os_ig_comments (
  comment_id text PRIMARY KEY,
  media_id text,
  from_id text,
  username text,
  text text,
  rule_id uuid REFERENCES public.os_ig_rules(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('sem_regra', 'respondido', 'falhou', 'ignorado')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_ig_comments_created_idx ON public.os_ig_comments (created_at DESC);

-- Leads: perfil do LinkedIn (Waalaxy) para não duplicar
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS linkedin_url text;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS instagram text;
CREATE INDEX IF NOT EXISTS crm_leads_linkedin_idx ON public.crm_leads (linkedin_url);
ALTER TABLE public.os_instagram_account ADD COLUMN IF NOT EXISTS api_host text NOT NULL DEFAULT 'graph.facebook.com';
CREATE INDEX IF NOT EXISTS crm_leads_instagram_idx ON public.crm_leads (instagram);

ALTER TABLE public.os_instagram_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_ig_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_ig_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.os_instagram_account, public.os_ig_rules, public.os_ig_comments FROM anon, authenticated;
