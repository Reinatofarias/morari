-- Link do Meet e título dos eventos do Google, para a agenda do OS mostrar
-- o link ao clicar num horário (inclusive nas sessões da agenda antiga).
ALTER TABLE public.os_calendar_busy ADD COLUMN IF NOT EXISTS meet_url text;
ALTER TABLE public.os_calendar_busy ADD COLUMN IF NOT EXISTS title text;

-- Força uma sincronização completa na próxima rodada, para preencher os eventos que já existem.
UPDATE public.os_calendar_sync SET sync_token = NULL;
