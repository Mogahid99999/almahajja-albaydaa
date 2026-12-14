# Live replies · instant mic · update prompt · Home quiz card — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Facebook-style replies in live comments; a mic that opens instantly with no audio cut; the store-update popup on every return; an admin-pinned quiz card on Home.

**Architecture:** Replies = `live_comments.parent_id` (one level) through the existing live-control → LiveKit data broadcast path. Mic = switch the audio profile and pre-publish a muted mic when the right to speak arrives (tap = unmute), plus a new Android native module that restarts WebRTC playout locally so the profile switch has no network round trip. Quiz card = `quizzes.home_pinned_at` + one small read RPC, separate from `get_home_page`.

**Tech Stack:** Expo SDK 56 / RN, livekit-client + @livekit/react-native (WebRTC `io.github.webrtc-sdk:android-prefixed:144.7559.15`), Supabase SQL + Deno edge function, Expo local modules (Kotlin), Jest (jest-expo), staging contract tests.

**Spec:** `docs/superpowers/specs/2026-12-14-live-replies-mic-update-quizcard-design.md` (+ owner 2026-12-14: do the native playout restart NOW; a store build follows).

## Global Constraints

- Arabic-first RTL UI; calm tone; tests assert visible Arabic copy, not testIDs.
- Migrations are append-only: new files `0184_live_comment_replies.sql`, `0185_quiz_home_pin.sql`; never edit an applied one. Run `node scripts/security-check.mjs` after each.
- Old apps (1.1.7 / 1.1.8 / 1.1.9 without this OTA) must keep working: the 5-arg `live_post_comment` keeps working, a broadcast reply is a valid old-shape comment, `get_home_page` is untouched.
- Every native call is optional: the JS falls back to today's behaviour when the native module is missing (an OTA on an old binary).
- Nothing reaches production (DB, edge function, admin web, OTA, `app_config`) without the owner's explicit approval. Never commit `ota-keys/private-key.pem`. Commit only when the owner asks.
- Edit the VPS / tunnel only while no live is running.

## Review Focus

1. A reply whose parent gets deleted → its replies disappear with it in every open app (the `del` message must drop children too). Test in Task 3.
2. A reply to a reply → stored under the TOP comment, never two levels. Test in Task 1 (SQL) and Task 3 (grouping).
3. Comments closed / author banned / blocked word → a reply is refused exactly like a comment. Test in Task 1.
4. Mic pre-publish when the OS permission is NOT granted → no permission dialog pops up on join; first tap asks (today's flow). Test in Task 4.
5. Demoted while the pre-published muted mic exists → unpublished, capture stopped, listening profile back. Test in Task 4.

---

### Task 1: Migration 0184 — replies in SQL

**Files:**
- Create: `supabase/migrations/0184_live_comment_replies.sql`
- Test: `tests/contract/liveCommentReplies.contract.test.ts`

**Interfaces:**
- Produces: column `live_comments.parent_id uuid null references live_comments(id) on delete cascade`; partial index `(parent_id) where parent_id is not null`.
- Produces: `live_post_comment(p_session uuid, p_user uuid, p_kind text, p_body text, p_anonymous boolean, p_parent uuid default null) returns jsonb` — replaces the 5-arg one (drop + recreate with the default so 5-arg calls still resolve; grants service_role only, as 0182).
- Produces: `live_comment_json(...)` adds key `"parent"` (uuid or null). All readers (`get_live_comments`, `admin_live_comments`, `get_live_comments_state`) get it through that one function.

- [ ] **Step 1: Write failing contract tests** (staging, follow the existing `tests/contract/*.contract.test.ts` setup that seeds its own section/session):
  - `reply is stored under its comment` → posted with `p_parent = c1` → row `parent = c1`.
  - `a reply to a reply is stored under the top comment` → `p_parent = r1` (child of c1) → `parent = c1`.
  - `a reply to a comment of another session is refused` → error `invalid_target`.
  - `a reply to a deleted comment is refused` → `invalid_target`.
  - `replies follow the comment rules` → with comments closed → `comments_closed`; rate limit applies.
  - `deleting the comment hides its replies` → `get_live_comments` returns neither.
- [ ] **Step 2: Run** `npm run test:contract -- liveCommentReplies` → FAIL (no column).
- [ ] **Step 3: Write the migration.** Copy the latest `live_post_comment` body (0182) and add: resolve `p_parent` → if its `parent_id` is not null use that; require same `session_id`, `deleted_at is null`, else `raise exception 'invalid_target'`. Soft delete of a comment also soft-deletes its replies (same transaction in `live_delete_comment`, latest body); `get_live_comments` excludes replies whose parent is deleted. Pin stays top-level only: `live_set_comment_pinned` refuses a reply (`invalid_target`).
- [ ] **Step 4: Apply to staging** (`node scripts/ops/q.mjs .env.staging.local "<file>" write` or the project's staging apply path), run the contract tests → PASS; run `node scripts/security-check.mjs` → all pass.
- [ ] **Step 5: Commit** (only when the owner asks — otherwise leave staged for the final commit).

### Task 2: live-control accepts `parentId`

**Files:**
- Modify: `supabase/functions/live-control/index.ts` (request parsing for `comment`, case `"comment"` ~line 708, header comment block)
- Modify: `supabase/functions/_shared/liveRules.ts` if the comment shape (`toPublicComment`) lives there
- Test: the existing live-control rule tests next to `_shared/liveRules.ts` (add cases)

**Interfaces:**
- Consumes: `live_post_comment(..., p_parent)` from Task 1.
- Produces: action `comment` body `{ sessionId, kind, text, anonymous, parentId?: uuid }`; broadcast `{t:'add', c}` where `c.parent` is a uuid or absent; `invalid_target` → 409 as for other comment actions.

- [ ] **Step 1: Failing tests:** `parses parentId as uuid or rejects bad_request`; `toPublicComment keeps parent`; `comment_pin on a reply → invalid_target`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Deploy to staging** (`npx supabase functions deploy live-control --project-ref <staging>`), rerun Task 1 contract tests through the function.

### Task 3: Client replies (API, cache, sheet UI)

**Files:**
- Modify: `src/api/liveComments.ts` — `LiveComment.parent?: string | null`; `toLiveComment` reads `parent`; `postLiveComment(input & { parentId?: string })`.
- Modify: `src/lib/liveCommentsCache.ts` — `applyCommentsMessage` on `del` also removes comments whose `parent === id`.
- Create: `src/lib/liveCommentThreads.ts` — `groupThreads(list: readonly LiveComment[]): { comment: LiveComment; replies: LiveComment[] }[]` (top-level in existing order; replies oldest → newest; an orphan reply whose parent isn't loaded is shown as top-level).
- Modify: `src/components/live/sheets/CommentsSheet.tsx` — «رد» action on each row; reply mode in the composer («الرد على <name or «تعليق»>» + ✕); replies indented under the comment; collapsed as «عرض n ردود» when n > 2 (last 2 visible), «إخفاء الردود»; a reply to a reply sets `parentId` to the top comment and prefixes «@name » when that name is shown. Pin action only on top-level rows.
- Test: `src/lib/__tests__/liveCommentThreads.test.ts`, `src/lib/__tests__/liveCommentsCache.test.ts` (add), `src/api/__tests__/liveComments.test.ts` (add), `tests/screens/liveCommentsReplies.test.tsx`.

**Interfaces:**
- Consumes: Task 2 broadcast/result shape.
- Produces: `groupThreads` above; `postLiveComment({ sessionId, kind, text, anonymous, parentId? })`.

- [ ] **Step 1: Failing tests:** `groupThreads nests replies under their comment in time order`; `an orphan reply shows as a comment`; `deleting a comment removes its replies`; `postLiveComment sends parentId`; screen: pressing «رد» shows «الرد على أحمد» and sending calls post with `parentId`; «عرض 3 ردود» expands.
- [ ] **Step 2: Run** `npx jest liveCommentThreads liveCommentsCache liveComments liveCommentsReplies` → FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** → PASS, plus `npm run typecheck`.

### Task 4: Mic — profile switch + muted pre-publish at grant (JS)

**Files:**
- Modify: `src/lib/liveClient.ts` — `applyAndroidProfile` calls `restartPlayoutLocally()` (Task 5) and falls back to `recreatePlayout(room)` when it returns false; new `prewarmMic(r: Run, room: LK.Room): Promise<void>`; call it (a) after connect when `canPublish && !rejoin && r.micWanted === "off"` and not the green-room host, (b) on `ParticipantPermissionsChanged` when the local participant goes from no-publish to `canPublish`. New sink event `{ type: "micReady" }` emitted after a successful pre-publish.
- Modify: `src/stores/liveStore.ts` — on `micReady` → `setForegroundMic(true)`.
- Test: `src/lib/__tests__/liveClient.prewarm.test.ts` (new, mocks like `liveClient.playout.test.ts`).

**Interfaces:**
- Consumes: native `LiveAudio.restartPlayout(): Promise<boolean>` (Task 5), wrapped in `liveClient.ts` as `restartPlayoutLocally()` via `requireOptionalNativeModule('LiveAudio')` (null → `false`), so the OTA branches carry no `modules/` import.
- Produces: `prewarmMic` (internal); `LiveClientEvent` gains `{ type: "micReady" }`.

`prewarmMic` behaviour: only if the mic permission is already granted (`PermissionsAndroid.check` on Android; `AudioModule.getRecordingPermissionsAsync()` from expo-audio on iOS) — never shows a dialog. Then `configureSpeakingAudio()`, create the mic track with `MIC_CAPTURE`, `mute()` it, publish it with `MIC_PUBLISH` under `selfMuting` (same as `restoreMic`'s muted branch — extract and share that code), set `r.micWanted = "muted"`, emit `micReady`. Any failure is swallowed (the tap path still works). `setMicEnabled(true)` on an existing muted publication is already just an unmute.

- [ ] **Step 1: Failing tests:** `a moderator who joins with the mic allowed gets a muted mic ready`; `no mic permission → nothing is published and no dialog is asked`; `promoted mid-live → muted mic ready + micReady event`; `demoted after prewarm → unpublished and listening profile`; `profile switch uses the local playout restart and does not unsubscribe`; `without the native module it falls back to resubscribing`.
- [ ] **Step 2: Run** `npx jest liveClient` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS (all liveClient suites) + typecheck.

### Task 5: Native module `live-audio` (Android) — local playout restart

**Files:**
- Create: `modules/live-audio/{package.json, expo-module.config.json, index.ts}`, `modules/live-audio/android/build.gradle`, `modules/live-audio/android/src/main/java/expo/modules/liveaudio/LiveAudioModule.kt`
- Test: `src/lib/__tests__/liveClient.prewarm.test.ts` covers the JS seam; device check in Task 8.

**Interfaces:**
- Produces: native module name `LiveAudio`, async function `restartPlayout(): Boolean` (Android only; `expo-module.config.json` platforms `["android"]`); resolves `false` on any native failure. `modules/live-audio/index.ts` only re-exports it for native tests.

Native algorithm (all by reflection, no Gradle dependency on LiveKit; every step in try/catch → `false`):
1. `adm = com.livekit.reactnative.LiveKitReactNative.audioDeviceModule` (Kotlin object getter); `track = adm.audioOutput` (field `audioOutput` of `livekit.org.webrtc.audio.JavaAudioDeviceModule`, a `WebRtcAudioTrack`).
2. Read `audioTrack` (private `android.media.AudioTrack`); if null → `false` (nothing playing). Keep `sampleRate = audioTrack.sampleRate`, `channels = audioTrack.channelCount`.
3. `threadChecker.detachThread()`; `stopPlayout()`; `threadChecker.detachThread()`; `initPlayout(sampleRate, channels, 1.0)` (must return ≥ 0); `startPlayout()` (must return true); `threadChecker.detachThread()` so WebRTC's own audio thread can call it again.
4. Run on a single background executor; log tag `LiveAudio` with duration; never throws to JS.

- [ ] **Step 1:** Write the module and `index.ts` (`requireOptionalNativeModule('LiveAudio')`).
- [ ] **Step 2:** `npx expo prebuild --platform android` (or the project's local build recipe, memory «Android release build recipe»), build a release APK, install on the A54.
- [ ] **Step 3:** In a staging live (two phones): as a moderator, tap the mic → logcat `LiveAudio restart ok <ms>`; audio of the sheikh doesn't stop (by ear and `rtpStats`), mic opens < 300 ms. Promote a listener → their audio gap < ~0.3 s. Speaker on loudspeaker → no echo in the room/recording (the 2026-09-30 regression).

### Task 6: Store-update prompt on every return

**Files:**
- Modify: `src/components/StoreUpdatePrompt.tsx` — `REOPEN_AFTER_MS = 60 * 1000`.
- Test: `tests/screens/storeUpdatePrompt.test.tsx` (update/extend).

- [ ] **Step 1: Failing test:** `asks again after a minute in the background` and `not after 20 seconds (sharing)`.
- [ ] **Step 2: Run** → FAIL. **Step 3:** change constant + doc comment. **Step 4:** PASS.
- [ ] **Step 5 (prod, owner-approved, at ship time):** `update app_config set value='1.1.8' where key='latest_app_version'; update app_config set value='' where key='latest_released_at';` — empty date ⇒ old UpdateGate's 30-day block never fires (verified in `f623d6b~1:src/components/UpdateGate.tsx`). Rollback: `latest_app_version = ''`.

### Task 7: Admin-pinned quiz card on Home

**Files:**
- Create: `supabase/migrations/0185_quiz_home_pin.sql`
- Modify: `src/api/quizzes.ts` — `getHomeQuizzes(): Promise<HomeQuiz[]>`, `setQuizHomePinned(quizId: string, pinned: boolean): Promise<void>`; `AdminQuizRow.homePinned: boolean`.
- Create: `src/hooks/useHomeQuizzes.ts` (TanStack, key `queryKeys.homeQuizzes`, staleTime 5 min, persisted like Home).
- Create: `src/components/home/HomeQuizCard.tsx`; Modify: `app/(student)/index.tsx` (render under ContinueCard).
- Modify: `app/admin/quizzes.tsx` — «تثبيت في الرئيسية» / «إلغاء التثبيت» per quiz; invalidates admin list.
- Test: `tests/contract/quizHomePin.contract.test.ts`, `tests/screens/homeQuizCard.test.tsx`.

**Interfaces:**
- SQL: `quizzes.home_pinned_at timestamptz null`; `admin_set_quiz_home_pinned(p_quiz uuid, p_pinned boolean) returns void` (security definer, `is_quiz_manager()` else `forbidden`); `get_home_quizzes() returns table(quiz_id uuid, title text, section_id uuid, section_title text, question_count int, availability text, my_status text /* 'none'|'done' */, my_score int)` — published quiz, visible section (same filter as the latest `get_quiz_intro`), `quiz_availability(...) = 'open'`, `home_pinned_at is not null`, order `home_pinned_at desc`, limit 3; granted to authenticated. Admin list RPC returns `home_pinned`.
- `type HomeQuiz = { id: string; title: string; sectionTitle: string; questionCount: number; status: 'none' | 'done'; score: number | null }`.
- Card copy: title, section, «n سؤالًا»; status «لم تبدأ بعد» / «أتممته · <score>%»; tap → `router.push('/quiz/' + id)`.

- [ ] **Step 1: Failing tests:** contract `only pinned, open, published quizzes are returned (max 3, newest pin first)`, `a student cannot pin (forbidden)`, `closed or unpublished pinned quiz is hidden`, `my_status done after a submitted attempt`; screen `shows the pinned quiz and opens it`, `shows «أتممته» with the score`, `nothing pinned → no card`.
- [ ] **Step 2: Run** → FAIL. **Step 3:** migration (staging) + security-check; API/hook/card/admin button. **Step 4:** PASS + typecheck + full `npx jest`.

### Task 8: Verify and ship (each prod step needs the owner's yes)

- [ ] Full `npx jest`, `npm run typecheck`, contract tests on staging, security-check.
- [ ] Local release APK on the A54 (staging env) — check replies UI, the mic (Task 5 step 3), Home quiz card, update prompt.
- [ ] Ask the owner, then: 0184 + 0185 on prod → security-check; `live-control` deploy prod; `app_config` change (Task 6 step 5); admin web redeploy.
- [ ] OTA: JS-only commits (replies, Task 4 with fallback, Task 6, Task 7, plus the «never signed out» fix) cherry-picked onto branches from `store-1.1.9` and `store-1.1.8` (`npm run ota:publish` refuses native diffs — `modules/live-audio` stays out). For that reason `liveClient.ts` reaches the native module through `requireOptionalNativeModule('LiveAudio')` from `expo-modules-core` inline, never by importing `modules/live-audio`.
- [ ] Store build 1.1.10 (version bump; carries `modules/live-audio`) — the owner builds/submits; tag `store-1.1.10`.
- [ ] Update memory: replies, mic, quiz card, update prompt.
