-- Closes the live recitation on the server. The requests (quran_pairs, 0190) and the log stay.
-- First: update app_config set value = 'off' where key = 'hifz_pair_enabled';
drop function if exists public.quran_pair(jsonb), public.quran_pair_finish(jsonb), public.quran_pair_soon(), public.quran_pair_called(uuid, uuid), public.quran_pair_admin(jsonb);
