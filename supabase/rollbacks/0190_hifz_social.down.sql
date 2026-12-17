-- Closes «معًا» on the server. The tables and their rows stay: they are the students' own.
-- First: update app_config set value = 'off' where key = 'hifz_social_enabled';
drop function if exists public.hifz_social(jsonb), public.quran_companion_search(text);
drop function if exists public.hifz_compare_mine(uuid, integer, jsonb), public.hifz_compare_sort(integer), public.hifz_social_act(uuid, integer, jsonb);
drop function if exists public.quran_companion_tell(uuid, public.notification_type, text, text, text, text), public.quran_companion_may(uuid, uuid), public.quran_companion_name(uuid);
drop function if exists public.quran_goal_done(uuid[], public.quran_shared_goals), public.hifz_week_of(uuid, integer), public.hifz_span_of(uuid, integer, integer), public.hifz_saturday(integer), public.hifz_faces(int4multirange);
