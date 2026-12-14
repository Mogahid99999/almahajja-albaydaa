# Live replies · instant mic · update prompt · quiz card on Home (2026-12-14)

Owner request (Arabic, verbatim intent): replies to live comments like Facebook; opening the
mic during a live must be instant with no audio cut, including for a listener just granted
the right to speak; the store-update popup must show on every opening; an admin can put a
quiz on the Home page as a card.

## 1. Replies to live comments
- Approaches: (a) one level of nesting, Facebook-style (picked); (b) unlimited tree; (c) quote-only flat replies. (b) is unreadable on a phone in a live, (c) is not what the owner asked.
- `live_comments.parent_id uuid null references live_comments(id) on delete cascade` (+ partial index). A reply to a reply is stored under the same top comment and starts with «@name» when that name is shown.
- live-control `comment` action accepts `parentId`; validates same session, parent not deleted, parent is top-level (else uses its parent). Same rate limit, same moderation, same close/blocked-word rules. Broadcast carries `p`.
- get_live_comments / admin views return `parent_id`. Client groups replies under their comment: «رد» button, «عرض n ردود» toggle, indented rows; delete/pin behave as today (pin only top-level).
- Old apps ignore `p` and show replies as ordinary comments. Needs: migration, live-control deploy, OTA.

## 2. Instant mic without an audio cut (Android; iOS gets the same pre-publish)
- Cause: the first mic tap switches the Android audio session media → communication (needed for the hardware echo canceller) and recreates the playout by unsubscribing/resubscribing every remote track over the network; the mic is published only after that. = 1–2 s silence + slow mic.
- Approaches: (a) move the switch to the moment the person GETS the right to speak and pre-publish the mic muted, so a tap is just «unmute» (picked, OTA); (b) everyone listens in call mode (rejected: Bluetooth drops to call quality, call volume keys); (c) native local playout restart (~0.1 s, no network) — needs a store build, kept as a follow-up.
- On join with publish rights, or when rights arrive mid-live: switch to the speaking profile, and if the mic permission is already granted, publish a muted mic track. Tap = unmute (instant). If the permission is not granted yet, the first tap asks for it and publishes (as today).
- Losing the right: unpublish and go back to the listening profile (as today).
- Honest limit: a listener promoted mid-live hears one ~1 s gap at the moment of promotion (before speaking), not when tapping. Removing that too = approach (c) in the next store build.

## 3. Store-update prompt
- Finding: it works; Android students are on 1.1.9 and iOS on 1.1.8, the newest in the stores, so there is nothing to offer them.
- Re-check on every return to the app after ≥ 60 s in the background (was 30 min); cold start unchanged. OTA.
- Versions ≤ 1.1.6 (old UpdateGate): set `app_config.latest_app_version = '1.1.8'` and `latest_released_at = ''`. Empty date → the old 30-day hard block can never trigger; they get only the dismissible banner. Reversible (set back to '').

## 4. Quiz card on Home (admin-pinned)
- `quizzes.home_pinned_at timestamptz null` (admin/quiz-manager only through the existing admin RPC/RLS). get_home_page returns pinned, published, currently-open quizzes (max 3, newest pin first) with section title, question count, the student's status (not started / done + score).
- Admin: «تثبيت في الرئيسية» / «إلغاء التثبيت» on the quiz in the admin quizzes screen.
- Student: a calm card on Home (below Continue) → opens the quiz page. Hidden when the quiz closes or is unpublished.
- Needs: migration, admin web deploy, OTA.

## Shipping
All four ship together after tests: migrations on prod (+ security-check), live-control deploy, admin web, OTA for 1.1.8 and 1.1.9 (and the pending «never signed out» fix with them, if approved).
