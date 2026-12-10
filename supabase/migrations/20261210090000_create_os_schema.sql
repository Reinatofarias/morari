-- Matheus OS: agenda, pacientes, secretária, conversas e financeiro.
--
-- Regras gerais
-- * Todo instante é timestamptz (UTC). O fuso do consultório fica em os_settings.
-- * Só o servidor acessa estas tabelas (chave service_role). RLS ligada e sem
--   políticas: nenhum acesso com a chave pública.
-- * Nada de conteúdo clínico aqui. Os campos de texto são administrativos.
-- * Valores em centavos (integer).

-- =====================================================================
-- Configurações (linha única)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.os_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  timezone text NOT NULL DEFAULT 'America/Porto_Velho',
  session_minutes smallint NOT NULL DEFAULT 50 CHECK (session_minutes BETWEEN 15 AND 240),
  buffer_minutes smallint NOT NULL DEFAULT 10 CHECK (buffer_minutes BETWEEN 0 AND 120),
  min_notice_hours smallint NOT NULL DEFAULT 12 CHECK (min_notice_hours BETWEEN 0 AND 336),
  booking_horizon_days smallint NOT NULL DEFAULT 30 CHECK (booking_horizon_days BETWEEN 1 AND 180),
  proposal_valid_hours smallint NOT NULL DEFAULT 24 CHECK (proposal_valid_hours BETWEEN 1 AND 168),
  reminder_hours_before smallint NOT NULL DEFAULT 24 CHECK (reminder_hours_before BETWEEN 1 AND 72),
  sync_max_age_minutes smallint NOT NULL DEFAULT 15 CHECK (sync_max_age_minutes BETWEEN 2 AND 240),
  secretary_mode text NOT NULL DEFAULT 'assistido' CHECK (secretary_mode IN ('desligado', 'assistido', 'automatico')),
  matheus_whatsapp text,              -- número do Matheus (E.164) que pode dar comandos
  crisis_message text NOT NULL DEFAULT
    'Sinto muito que você esteja passando por isso. Se estiver em risco agora, ligue 188 (CVV, gratuito, 24h) ou 192 (SAMU). Vou avisar o Matheus imediatamente.',
  public_booking_enabled boolean NOT NULL DEFAULT true,
  calendar_ids text[] NOT NULL DEFAULT '{}',  -- agendas do Google que bloqueiam horários
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.os_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Jornada semanal (hora de parede no fuso do consultório)
CREATE TABLE IF NOT EXISTS public.os_work_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),   -- 0 = domingo
  start_time time NOT NULL,
  end_time time NOT NULL,
  CHECK (end_time > start_time)
);
INSERT INTO public.os_work_hours (weekday, start_time, end_time)
SELECT d, '08:00', '12:00' FROM generate_series(1, 5) AS d
WHERE NOT EXISTS (SELECT 1 FROM public.os_work_hours);
INSERT INTO public.os_work_hours (weekday, start_time, end_time)
SELECT d, '14:00', '19:00' FROM generate_series(1, 5) AS d
WHERE (SELECT count(*) FROM public.os_work_hours) = 5;

-- =====================================================================
-- Pacientes e plano de atendimento
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.os_patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  whatsapp text,                     -- E.164, ex.: +5569999999999
  email text,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pausado', 'encerrado')),
  modality text NOT NULL DEFAULT 'online' CHECK (modality IN ('online', 'presencial')),
  started_on date,
  admin_notes text,                  -- só administrativo (ex.: "prefere manhã")
  whatsapp_consent boolean NOT NULL DEFAULT false,
  source_lead_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS os_patients_whatsapp_key ON public.os_patients (whatsapp) WHERE whatsapp IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.os_care_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.os_patients(id) ON DELETE CASCADE,
  frequency text NOT NULL CHECK (frequency IN ('semanal', 'quinzenal', '2x_mes', '4x_mes', 'avulso')),
  preferred_weekday smallint CHECK (preferred_weekday BETWEEN 0 AND 6),
  preferred_time time,
  anchor_date date,                  -- referência da quinzena
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS os_care_plans_active_key ON public.os_care_plans (patient_id) WHERE active;

-- Condições comerciais com vigência (o histórico nunca é apagado)
CREATE TABLE IF NOT EXISTS public.os_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.os_patients(id) ON DELETE CASCADE,
  billing_mode text NOT NULL CHECK (billing_mode IN ('avulso', 'assinatura')),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),       -- por sessão (avulso) ou mensal (assinatura)
  sessions_included smallint CHECK (sessions_included >= 0),     -- assinatura
  extra_session_cents integer CHECK (extra_session_cents >= 0),  -- assinatura: sessão excedente
  charge_no_show boolean NOT NULL DEFAULT false,                 -- só se estiver no contrato
  valid_from date NOT NULL,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS os_prices_patient_idx ON public.os_prices (patient_id, valid_from DESC);

-- =====================================================================
-- Agenda
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.os_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid REFERENCES public.os_patients(id) ON DELETE SET NULL,
  lead_id uuid,                      -- sessão de diagnóstico de quem ainda não é paciente
  contact_name text,
  contact_whatsapp text,
  kind text NOT NULL DEFAULT 'sessao' CHECK (kind IN ('sessao', 'diagnostico')),
  modality text NOT NULL DEFAULT 'online' CHECK (modality IN ('online', 'presencial')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'agendada'
    CHECK (status IN ('proposta', 'agendada', 'confirmada', 'realizada', 'falta', 'cancelada')),
  needs_reschedule boolean NOT NULL DEFAULT false,   -- conflito com bloqueio: fica visível até resolver
  proposal_expires_at timestamptz,
  replaces_session_id uuid REFERENCES public.os_sessions(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'os' CHECK (source IN ('os', 'link_publico', 'secretaria', 'importado')),
  meet_url text,
  google_event_id text,
  idempotency_key text UNIQUE,
  cancel_reason text,
  confirmed_at timestamptz,
  completed_at timestamptz,          -- realizada: só por confirmação do Matheus
  reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS os_sessions_starts_idx ON public.os_sessions (starts_at);
CREATE INDEX IF NOT EXISTS os_sessions_patient_idx ON public.os_sessions (patient_id, starts_at DESC);
-- Nunca duas sessões ativas no mesmo intervalo (proteção final contra reserva dupla)
ALTER TABLE public.os_sessions DROP CONSTRAINT IF EXISTS os_sessions_no_overlap;
ALTER TABLE public.os_sessions ADD CONSTRAINT os_sessions_no_overlap
  EXCLUDE USING gist (tstzrange(starts_at, ends_at, '[)') WITH &&)
  WHERE (status IN ('agendada', 'confirmada'));

-- Bloqueios feitos no OS (o motivo é particular e nunca vai para o link público)
CREATE TABLE IF NOT EXISTS public.os_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text,
  source text NOT NULL DEFAULT 'os' CHECK (source IN ('os', 'comando')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS os_blocks_range_idx ON public.os_blocks USING gist (tstzrange(starts_at, ends_at, '[)'));

-- Cópia dos horários ocupados no Google (sem título nem descrição)
CREATE TABLE IF NOT EXISTS public.os_calendar_busy (
  calendar_id text NOT NULL,
  google_event_id text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  os_session_id uuid,                -- preenchido quando o evento foi criado pelo OS
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (calendar_id, google_event_id),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS os_calendar_busy_range_idx ON public.os_calendar_busy USING gist (tstzrange(starts_at, ends_at, '[)'));

CREATE TABLE IF NOT EXISTS public.os_calendar_sync (
  calendar_id text PRIMARY KEY,
  sync_token text,
  channel_id text,
  channel_resource_id text,
  channel_token text,
  channel_expires_at timestamptz,
  last_synced_at timestamptz,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- Conversas e secretária
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.os_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'linkedin')),
  external_id text NOT NULL,         -- telefone E.164, id do Instagram ou do LinkedIn
  display_name text,
  patient_id uuid REFERENCES public.os_patients(id) ON DELETE SET NULL,
  lead_id uuid,
  secretary_enabled boolean NOT NULL DEFAULT true,
  needs_reply boolean NOT NULL DEFAULT false,
  unread_count integer NOT NULL DEFAULT 0,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,   -- estado do fluxo em andamento (ex.: opções oferecidas)
  last_inbound_at timestamptz,               -- abre a janela de 24h do WhatsApp
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel, external_id)
);
CREATE INDEX IF NOT EXISTS os_conversations_last_idx ON public.os_conversations (last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.os_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.os_conversations(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  author text NOT NULL CHECK (author IN ('contato', 'matheus', 'secretaria', 'sistema')),
  body text NOT NULL DEFAULT '',
  media_type text,                   -- audio, image, document...
  template_name text,
  status text NOT NULL DEFAULT 'enviada'
    CHECK (status IN ('recebida', 'rascunho', 'pendente', 'enviada', 'entregue', 'lida', 'falhou')),
  external_id text UNIQUE,
  error text,
  send_attempts smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_messages_conversation_idx ON public.os_messages (conversation_id, created_at);

-- Fila de pendências: tudo o que precisa do Matheus
CREATE TABLE IF NOT EXISTS public.os_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN
    ('remarcar', 'aprovar_mensagem', 'fora_do_fluxo', 'crise', 'conflito_agenda', 'cobranca', 'falha_envio', 'agenda_desatualizada')),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'resolvida', 'descartada')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgente')),
  title text NOT NULL,
  detail text,
  patient_id uuid REFERENCES public.os_patients(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.os_sessions(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.os_conversations(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.os_messages(id) ON DELETE CASCADE,
  dedupe_key text UNIQUE,            -- evita a mesma pendência duas vezes
  payload jsonb,                     -- ação preparada pela secretária, executada só na aprovação
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS os_tasks_open_idx ON public.os_tasks (status, priority, created_at);

-- Trilha de auditoria (sem conteúdo de mensagem nem dado clínico)
CREATE TABLE IF NOT EXISTS public.os_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL CHECK (actor IN ('matheus', 'secretaria', 'sistema', 'google', 'whatsapp', 'publico')),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS os_audit_entity_idx ON public.os_audit (entity, entity_id, created_at DESC);

-- Webhooks já processados (idempotência de Google e WhatsApp)
CREATE TABLE IF NOT EXISTS public.os_webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

-- Métricas de prospecção: que mensagem, de qual número, gerou resposta
CREATE TABLE IF NOT EXISTS public.os_outreach (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'instagram', 'linkedin')),
  sender text,                       -- número ou conta que enviou
  script_key text NOT NULL,          -- identificador do roteiro/padrão de mensagem
  sent_at timestamptz NOT NULL DEFAULT now(),
  replied_at timestamptz,
  meeting_booked_at timestamptz
);
CREATE INDEX IF NOT EXISTS os_outreach_script_idx ON public.os_outreach (script_key, sent_at DESC);

-- =====================================================================
-- Financeiro
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.os_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.os_patients(id) ON DELETE CASCADE,
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),   -- primeiro dia do mês
  status text NOT NULL DEFAULT 'aprovada' CHECK (status IN ('aprovada', 'enviada', 'paga', 'cancelada')),
  total_cents integer NOT NULL CHECK (total_cents >= 0),
  breakdown jsonb NOT NULL,          -- memória de cálculo no momento da aprovação
  payment_link text,
  supersedes_id uuid REFERENCES public.os_invoices(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  paid_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text
);
-- Uma cobrança válida por paciente e mês. Correção = cancelar a anterior e aprovar outra.
CREATE UNIQUE INDEX IF NOT EXISTS os_invoices_one_per_month ON public.os_invoices (patient_id, competence)
  WHERE status <> 'cancelada';

-- =====================================================================
-- Gatilhos de updated_at
-- =====================================================================
CREATE OR REPLACE FUNCTION public.os_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS os_patients_touch ON public.os_patients;
CREATE TRIGGER os_patients_touch BEFORE UPDATE ON public.os_patients
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();
DROP TRIGGER IF EXISTS os_sessions_touch ON public.os_sessions;
CREATE TRIGGER os_sessions_touch BEFORE UPDATE ON public.os_sessions
  FOR EACH ROW EXECUTE FUNCTION public.os_touch_updated_at();

-- =====================================================================
-- Reserva atômica
-- =====================================================================
-- Revalida tudo dentro de uma transação com trava: bloqueios do OS, horários
-- ocupados no Google, agenda antiga e sessões ativas. A restrição de exclusão
-- de os_sessions é a última barreira contra duas reservas simultâneas.
-- Com a mesma chave de idempotência, devolve a reserva já feita.
CREATE OR REPLACE FUNCTION public.os_book_session(
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_idempotency_key text,
  p_source text,
  p_kind text DEFAULT 'sessao',
  p_patient_id uuid DEFAULT NULL,
  p_contact_name text DEFAULT NULL,
  p_contact_whatsapp text DEFAULT NULL,
  p_status text DEFAULT 'agendada',
  p_replaces_session_id uuid DEFAULT NULL,
  p_require_fresh_sync boolean DEFAULT true
)
RETURNS public.os_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.os_sessions;
  v_row public.os_sessions;
  v_max_age smallint;
  v_stale boolean;
BEGIN
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.os_sessions WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN RETURN v_existing; END IF;
  END IF;

  IF p_status NOT IN ('agendada', 'confirmada') THEN
    RAISE EXCEPTION 'status_invalido' USING ERRCODE = 'P0001';
  END IF;

  -- Uma reserva por vez
  PERFORM pg_advisory_xact_lock(hashtext('os_booking'));

  IF p_require_fresh_sync THEN
    SELECT sync_max_age_minutes INTO v_max_age FROM public.os_settings WHERE id = 1;
    SELECT
      count(*) = 0 OR bool_or(last_synced_at IS NULL OR last_synced_at < now() - make_interval(mins => v_max_age))
      INTO v_stale
    FROM public.os_calendar_sync;
    IF v_stale THEN
      RAISE EXCEPTION 'agenda_desatualizada' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.os_blocks
    WHERE tstzrange(starts_at, ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'horario_bloqueado' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.os_calendar_busy
    WHERE (p_replaces_session_id IS NULL OR os_session_id IS DISTINCT FROM p_replaces_session_id)
      AND (os_session_id IS NULL OR os_session_id NOT IN (
        SELECT id FROM public.os_sessions WHERE status IN ('cancelada', 'falta', 'proposta')))
      AND tstzrange(starts_at, ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'horario_ocupado_google' USING ERRCODE = 'P0001';
  END IF;

  -- Agenda antiga (tabela appointments), enquanto ela existir
  IF to_regclass('public.appointments') IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.status = 'confirmado'
      AND tstzrange(
            (a.date + a.start_time) AT TIME ZONE 'America/Sao_Paulo',
            (a.date + a.end_time) AT TIME ZONE 'America/Sao_Paulo', '[)')
          && tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'horario_ocupado' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    INSERT INTO public.os_sessions (
      patient_id, contact_name, contact_whatsapp, kind, starts_at, ends_at, status,
      source, idempotency_key, replaces_session_id, confirmed_at
    ) VALUES (
      p_patient_id, p_contact_name, p_contact_whatsapp, coalesce(p_kind, 'sessao'), p_starts_at, p_ends_at, p_status,
      p_source, p_idempotency_key, p_replaces_session_id,
      CASE WHEN p_status = 'confirmada' THEN now() END
    ) RETURNING * INTO v_row;
  EXCEPTION WHEN exclusion_violation THEN
    RAISE EXCEPTION 'horario_ocupado' USING ERRCODE = 'P0001';
  END;

  INSERT INTO public.os_audit (actor, action, entity, entity_id, data)
  VALUES (CASE WHEN p_source = 'link_publico' THEN 'publico' WHEN p_source = 'secretaria' THEN 'secretaria' ELSE 'matheus' END,
          'reservar', 'sessao', v_row.id::text,
          jsonb_build_object('source', p_source, 'kind', v_row.kind));

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.os_book_session FROM PUBLIC, anon, authenticated;

-- =====================================================================
-- Segurança: só o servidor (service_role) acessa
-- =====================================================================
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'os_settings', 'os_work_hours', 'os_patients', 'os_care_plans', 'os_prices', 'os_sessions',
    'os_blocks', 'os_calendar_busy', 'os_calendar_sync', 'os_conversations', 'os_messages',
    'os_tasks', 'os_audit', 'os_webhook_events', 'os_outreach', 'os_invoices'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;
