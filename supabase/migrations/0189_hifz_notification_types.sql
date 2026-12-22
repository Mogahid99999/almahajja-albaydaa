-- =============================================================================
-- 0189_hifz_notification_types.sql
-- المَحجّة البَيْضَاء — منظومة الحفظ, phase م5: notification types, alone, since a
-- new enum label cannot be used in the transaction that adds it.
--   quran_companion_request   an invitation, or its acceptance
--   quran_companion_activity  an encouragement, a reminder, a shared goal
--   quran_pair_request        a live recitation (phase م6)
-- Sent only to accounts that use the module. Like the general types they leave
-- the inbox after 3 days (0151): the module's own screens keep what matters.
-- Append-only, idempotent. An enum label is not removed on rollback.
-- =============================================================================
alter type public.notification_type add value if not exists 'quran_companion_request';
alter type public.notification_type add value if not exists 'quran_companion_activity';
alter type public.notification_type add value if not exists 'quran_pair_request';
