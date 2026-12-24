# Smart tasmee' in the hifz session — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hifz session listens while the student recites from memory: words appear as they are said, a memorization slip stops him (vibrate + shake), and after «انتهيت» a results sheet and a review on the real pages show likely mistakes; rating and plan stay the student's.

**Architecture:** The engine pieces already in `src/tasmee/` (follow, judge, explain) get a thin service (`src/tasmee/engine.ts`) and a listening hook (`src/tasmee/useListen.ts`) lifted out of the lab screen. The session screen (`src/hifz/ui/screens/Session.tsx`) gets a listening mode driven by that hook through the existing `WordMask`, plus a results sheet and a review mode in new files under `src/hifz/ui/listen/`. Results are stored on the phone next to the take's recording; nothing goes to our server.

**Tech Stack:** Expo SDK 56 / React Native, TypeScript strict, Zustand, TanStack Query, expo-file-system, Kotlin Expo module `modules/quranlab-tasmee` over QuranLab TajweedFormer 4.1.2 (`ai.quranlab:tajweedformer:4.1.2`), Jest + RNTL 14 (async API).

**Spec:** `docs/superpowers/specs/2026-12-24-tasmee-ai-session-design.md` (read it first; this plan argues from it). Approved prototype: `App/_work/tasmee-ux/index.html` (open with `?demo=listen|result|review`).

> **Executed 2026-12-24.** Where the build differs from this plan, the spec's §7 «As built» is right: the sharing
> switch is `sharingOff()` only (never on), following uses a moving window (`Follower`), the screen tests live in
> `tests/screens/hifz-smart-tasmee.test.tsx`, and «مواضع عشوائية» (Task 9, first half) was not built.

## Global Constraints

- All student-facing copy is Arabic; tests assert on the Arabic text (project rule), never on testIDs.
- Orange/blue wording always starts «يُرجَّح»; every results/explain surface shows `AI_NOTE` («تنبيه آلي وقد يخطئ؛ والمرجع المصحف والشيخ.») and `COVERAGE_NOTE` from `src/tasmee/explain.ts`.
- Never flag ghunna, ikhfa, idgham, tafkheem (already enforced in `mergeVerdict`; do not add new checks).
- No audio and no result leaves the phone through our code. No migration, no sync, no new server table.
- QuranLab sharing sheet: **off** for women and guests (gender unknown), **untouched** for signed-in men. Telemetry untouched for everyone. Off is set through the SDK's own `TajweedSharing.setOn(false)` before the first model call.
- Remote off-switch: `app_config` key `tasmee_ai`; value `'false'` = feature off; anything else or missing = on (my call: it is a pull-back switch; the feature only exists in binaries that carry the native module). Creating the row on prod needs the owner's approval.
- Feature check = flag on AND `Platform.OS === 'android'` AND `quranLabTasmee?.isSupported()`. When false: today's session exactly (hide/reveal by hand + «سجّل صوتي»).
- Vibration: `Vibration.vibrate(70)` from `react-native` (no new dependency).
- Native change ⇒ store build (not OTA). The JS must still run on a binary without the module (`quranLabTasmee` is `null` → feature off).
- Commits: no tool attribution anywhere; never commit `.env*`, local settings, `supabase/.temp/cli-latest`.
- RNTL 14 is async: `await render(...)`, `await fireEvent.press(...)`. Mock at the hook seam; `jest.mock` factory variables start with `mock`.

## Review Focus

1. **Student goes back and re-reads earlier ayat** — words already shown must stay shown, the page must not jump forward, and no word turns red for the repetition (follow's last-reading rule). Test in Task 4.
2. **Student stops after half a page and presses «انتهيت»** — unread words are not mistakes; the title is «توقفت عند …» and the lead counts read words only. Test in Task 6.
3. **Same slip reported on several chunks** — the phone vibrates once per slipped word, not on every chunk while it stays slipped. Test in Task 4.
4. **Microphone permission refused, or the model still downloading** — the session stays usable in today's manual mode with one clear sentence; no crash, no stuck «يسمعك الآن». Test in Task 5.
5. **Leaving the session mid-take (close, back, app to background)** — the take is cancelled and the mic released; nothing is saved as a result. Test in Task 5.

---

### Task 1: Device check — can the take be recorded while the engine listens?

The SDK opens the microphone itself (`TajweedModel.listen(opts)`); the spec needs the take's audio for «اسمعها بصوتك» and the recordings folder. This task decides how, on the real phone, before any product code depends on it. No product code is kept from this task.

**Files:**
- Modify (temporarily, revert after): `app/(student)/hifz/tasmee-lab.tsx`
- Modify: `docs/superpowers/specs/2026-12-24-tasmee-ai-session-design.md` (§7, record the result)

- [ ] **Step 1:** In the lab, start the existing `useTake()` recorder (`src/hifz/recording/useTake.ts`) right after `ql.start('mic', null)` and stop it after `ql.finish()`. Build the lab APK with `lab_build.ps1` and install on device R5CX10P3BPL.
- [ ] **Step 2:** Recite al-Fatiha. Pass = both hold: (a) the lab's follow marks all words `ok` as before, (b) the saved recording plays the whole recitation (not silence). Try once on Android 13+ (R5CX10P3BPL) and once on the Android 10 emulator.
- [ ] **Step 3:** Write the outcome in spec §7 under "Where the take audio is stored":
  - **Pass →** "Recording: `useTake` alongside the engine." Later tasks use `useTake` unchanged.
  - **Fail →** "Recording: not available alongside the engine." Then in Tasks 5 and 8: no take audio is kept, «اسمعها بصوتك» is hidden, and the results are stored keyed by the session event id instead of the recording id. Do NOT feed audio to the SDK from our own recorder (that would change how QuranLab's sharing receives audio; it needs the owner's and QuranLab's say first — raise it with the owner).
- [ ] **Step 4:** Revert the lab change (`git checkout -- "app/(student)/hifz/tasmee-lab.tsx"` only if the file had no other uncommitted edits; otherwise remove the two added calls by hand).
- [ ] **Step 5: Commit** the spec note: `git add docs/superpowers/specs/2026-12-24-tasmee-ai-session-design.md && git commit -m "Tasmee: record whether the take can be recorded alongside the engine"`

### Task 2: Engine service, sharing switch and feature check

**Files:**
- Modify: `modules/quranlab-tasmee/android/src/main/java/expo/modules/quranlabtasmee/QuranLabTasmeeModule.kt`
- Modify: `modules/quranlab-tasmee/index.ts`
- Create: `src/tasmee/engine.ts`
- Modify: `src/api/appContent.ts`
- Create: `src/hooks/useTasmeeAi.ts`
- Test: `src/tasmee/__tests__/engine.test.ts`, `src/api/__tests__/tasmeeFlag.test.ts`

**Interfaces:**
- Produces (native, `index.ts`): `setSharing(on: boolean): Promise<void>` — creates the `TajweedClient` if absent and calls `client.sharing.setOn(on)`; must run before `prepare()`.
- Produces (`src/tasmee/engine.ts`):
  - `sharingAllowed(u: { isGuest: boolean; gender: string | null } | null): boolean` — true only for `!isGuest && gender === 'male'`.
  - `engineReady(u): Promise<QlModelInfo>` — calls `setSharing(sharingAllowed(u))` then `prepare()`; caches the promise per sharing value (a second call with the same value returns the same promise).
  - `loadPassage(a: number, b: number): Promise<PassageWord[]>` where `PassageWord = JudgeWord & { g: number; w: number; text: string }` — global ayah range, one entry per word, `(g, w)` = the `WordMask` key (ayah global index, word position in the approved text line). Logic is the lab's `loadPassage` (`app/(student)/hifz/tasmee-lab.tsx`, forms deduped, `wasl` per form, blank/wordBar ids removed). If an ayah's reference word count differs from its text line, throw `Error('passage_mismatch')`.
- Produces (`src/api/appContent.ts`): `getTasmeeAiEnabled(): Promise<boolean>` — reads `app_config` key `tasmee_ai`; `false` only when the value is the string `'false'`; on error returns `true` (same "never look broken" convention; the cached value wins offline through the persisted query cache).
- Produces (`src/hooks/useTasmeeAi.ts`): `useTasmeeAi(): { available: boolean }` — flag (TanStack Query, key `['tasmee_ai']`, staleTime 1 h) && android && `quranLabTasmee?.isSupported()`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/tasmee/__tests__/engine.test.ts
it('sharing stays on only for signed-in men', () => {
  expect(sharingAllowed({ isGuest: false, gender: 'male' })).toBe(true);
  expect(sharingAllowed({ isGuest: false, gender: 'female' })).toBe(false);
  expect(sharingAllowed({ isGuest: true, gender: 'male' })).toBe(false);
  expect(sharingAllowed({ isGuest: false, gender: null })).toBe(false);
  expect(sharingAllowed(null)).toBe(false);
});
it('turns sharing off before the model is prepared for a woman', async () => {
  // mock quranLabTasmee with jest.fn() setSharing/prepare that push their name to mockCalls
  await engineReady({ isGuest: false, gender: 'female' });
  expect(mockCalls).toEqual(['setSharing:false', 'prepare']);
});
it('loadPassage keys words by ayah and position', async () => {
  // mock reference(1,1) → 4 words, loadQuranText → Fatiha line 1 of 4 words
  const ws = await loadPassage(0, 0);
  expect(ws.map((w) => [w.g, w.w])).toEqual([[0, 0], [0, 1], [0, 2], [0, 3]]);
});
// src/api/__tests__/tasmeeFlag.test.ts — mock @/lib/supabase
it('the flag is off only for the string false', ...)  // 'false' → false; 'true' → true; no row → true; error → true
```

- [ ] **Step 2:** Run `npx jest src/tasmee/__tests__/engine.test.ts src/api/__tests__/tasmeeFlag.test.ts` — expect FAIL (modules not defined).
- [ ] **Step 3:** Implement the Kotlin `AsyncFunction("setSharing") { on: Boolean, promise -> ... }` (create the client the same way `ensureModel` does, then `client.sharing.setOn(on)`); add it to `QuranLabTasmeeNative` in `index.ts`. Rewrite both header comments (Kotlin + `index.ts`): the men-only rule is withdrawn; women and guests get sharing off by `setSharing(false)` under QuranLab's exemption of 2026-12-24; telemetry is never touched.
- [ ] **Step 4:** Implement `engine.ts`, `getTasmeeAiEnabled`, `useTasmeeAi`.
- [ ] **Step 5:** Run the tests and `npm run typecheck` — expect PASS / clean.
- [ ] **Step 6: Commit** — `git commit -m "Tasmee: engine service, sharing off for women and guests, remote switch"`

### Task 3: Word looks for listening and review in the mushaf page

**Files:**
- Create: `src/tasmee/colors.ts`
- Modify: `src/hifz/wordMask.ts` (`WordLook` union)
- Modify: `src/components/mushaf/MushafPage.tsx` (styles + label per look, around lines 180–186 and the `styles` block)
- Test: `tests/screens/mushafLooks.test.tsx`

**Interfaces:**
- Produces: `WordLook` gains `'next'` (hidden, gold underline under the band), `'shake'` (hidden + a short horizontal shake, ~300 ms, RN `Animated`, then back to `'next'` look), `'peeked'` (plain, muted ink), `'red'`, `'orange'`, `'blue'` (plain word in that colour) and `'faint'` (unread in review, opacity 0.35).
- Colours (the owner-approved lab colours, moved out of the lab before it is deleted): create `src/tasmee/colors.ts` exporting `TASMEE_COLOR = { red: '#b23a2e', orange: '#c77d16', blue: '#2f6fa3', next: '#c9a227' } as const`; the gold underline uses `TASMEE_COLOR.next`.
- Hidden looks keep the existing mechanism (opacity, `hiddenBar`), never `color: 'transparent'` (renders black on Android).

- [ ] **Step 1: Write the failing test** — render one `MushafPage` word with each look; assert the accessibility label: `'كلمة مخفية'` for `next`/`shake`; for `red` the label ends with `'، خطأ في الحفظ'`, for `orange` `'، يُرجَّح خطأ في النطق'`, for `blue` `'، يُرجَّح خطأ في المد'`; for `faint` `'، لم تُقرأ'`.
- [ ] **Step 2:** Run `npx jest tests/screens/mushafLooks.test.tsx` — FAIL.
- [ ] **Step 3:** Implement the looks.
- [ ] **Step 4:** Run the test + `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Mushaf page: word looks for listening and review"`

### Task 4: Listening hook

**Files:**
- Create: `src/tasmee/live.ts` (pure)
- Create: `src/tasmee/useListen.ts`
- Test: `src/tasmee/__tests__/live.test.ts`

**Interfaces:**
- Consumes: `engineReady`, `loadPassage`, `PassageWord` (Task 2); `follow`, `planSegments`, `mergeVerdict` (existing).
- Produces (`live.ts`):
  - `type LiveWord = 'hidden' | 'shown' | 'slip' | 'peeked'`
  - `type LiveState = { words: LiveWord[]; next: number; furthest: number; slips: Set<number>; stuck: number | null }`
  - `step(prev: LiveState, r: FollowResult): { state: LiveState; buzz: number | null }` — a word becomes `shown` when follow marks it `ok`/`slip` (slip = vowel/letter, not shown live) and is never hidden again; `wrong`/`skipped` → recorded in `slips` and `stuck = k` until a later reading of k is `ok`/`slip`, then `stuck = null` and the word is `shown` (it stays in `slips`); `buzz = k` only the first time k enters `slips`; `next` = first index after `furthest` that is not shown; `furthest = max(prev.furthest, r.current)`.
  - `peek(prev: LiveState, k: number): LiveState` — word k → `peeked`; if k was not in `slips`, add it (spec §5.6: an unprompted reveal counts as a memorization mistake, «كشفتها»).
- Produces (`useListen.ts`): `useListen(a: number, b: number): Listen` with
  `type Listen = { phase: 'idle' | 'preparing' | 'on' | 'judging' | 'done' | 'off'; words: PassageWord[]; live: LiveState; seconds: number; result: TakeResult | null; offReason: string | null; start(): Promise<void>; finish(): Promise<void>; cancel(): void; peekWord(): void; peekAyah(): void }`
  and `type TakeResult = { words: PassageWord[]; verdict: Verdict; peeked: number[]; slips: number[]; read: number; wordStartMs: (number | null)[] }`.
  The chunk handler is the lab's `onChunk` (window `maxWord: furthest + 80`); `finish()` is the lab's `stop` with preset `'strict'` (export it from `engine.ts` as `SITE_PRESET`) and `{ experimental: false }`; `wordStartMs[k]` = `firstMs` of the first heard token in `r.span[k]` (null when not read). `offReason` copy: mic refused «لم يُسمح باستخدام الميكروفون، فالتسميع اليدوي متاح كما هو.»; engine error «تعذّر تشغيل الاستماع الآن، فالتسميع اليدوي متاح كما هو.».

- [ ] **Step 1: Write the failing tests** (`live.test.ts`, build `FollowResult` fixtures by hand):
  - `it('shows a word once read and never hides it again when the student goes back')` — step with current 5 then a result where words 2–4 are re-read: words 0–4 stay `shown`, `next` stays 5.
  - `it('buzzes once per slipped word')` — two consecutive results with word 3 `skipped` → first `buzz === 3`, second `buzz === null`, `stuck === 3`.
  - `it('a correct re-read clears the stop but keeps the word red')` — then word 3 `ok` → `stuck === null`, `words[3] === 'shown'`, `slips.has(3)`.
  - `it('a reveal without a slip counts as a memorization mistake')` — `peek(state, 6)` → `words[6] === 'peeked'`, `slips.has(6)`.
- [ ] **Step 2:** Run `npx jest src/tasmee/__tests__/live.test.ts` — FAIL.
- [ ] **Step 3:** Implement `live.ts`, then `useListen.ts` (subscribe to `onChunk`/`onEvent` on mount, remove on unmount; `cancel()` calls `quranLabTasmee.cancel()` and resets to `idle`; unmount calls `cancel()`).
- [ ] **Step 4:** Run tests + typecheck — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Tasmee: listening hook with live follow, stop on slip, reveal"`

### Task 5: Listening mode in the session screen

**Files:**
- Create: `src/hifz/ui/listen/ListenDock.tsx`
- Modify: `src/hifz/ui/screens/Session.tsx` (test-mode dock ~lines 180–190 and the dock render; mask sync; auto page turn)
- Test: `tests/screens/sessionListen.test.tsx`

**Interfaces:**
- Consumes: `useTasmeeAi` (Task 2), `useListen`, `LiveState` (Task 4), looks (Task 3), `useTake` per Task 1's outcome.
- Behaviour (spec §5.1, §5.5, §5.6):
  - When `available` and the session is in test mode, the dock's «سجّل صوتي» is replaced by the listening flow; when not available, nothing changes.
  - Mask sync: on every `live` change, set `(g, w)` of each word to `shown → 'plain'`, `peeked → 'peeked'`, `slip` while `stuck === k` → `'shake'` once then `'next'`, `next → 'next'`, others `'hidden'`. Only changed words are set (WordMask notifies per word).
  - On `buzz !== null`: `Vibration.vibrate(70)`.
  - Auto turn: when `pageNo(words[live.next].g)` differs from the shown page, `change({ p, g })`; in «آية آية»/«نص أكبر» advance to the next ayah/stretch the same way.
  - Dock while `on`: status «يسمعك الآن · mm:ss»; tools «اكشف كلمة» (`peekWord`, counts in `did.current.peeks`), «اكشف آية» (`peekAyah`, counts once); main «انتهيت» → `finish()`; when `stuck !== null` the status line is replaced by «توقّف قليلًا: تذكّر الكلمة ثم أعد قراءتها، أو اكشفها.»
  - `preparing` shows «جارٍ تجهيز الاستماع…» with the download progress if any; `judging` shows «جارٍ فحص قراءتك…».
  - Close/back/app background during `on` → `cancel()`; no result saved.
  - `off` → show `offReason` once (`say(...)`) and fall back to the manual test mode.

- [ ] **Step 1: Write the failing tests** (mock `@/hooks/useTasmeeAi` and `@/tasmee/useListen`):
  - `it('shows today\'s record button when the feature is off')` — `available: false` → «سجّل صوتي» present, «يسمعك الآن» absent.
  - `it('listening replaces the record button')` — `available: true`, phase `on` → «اكشف كلمة», «اكشف آية», «انتهيت» present, «سجّل صوتي» absent.
  - `it('asks the student to remember the word on a slip')` — `stuck: 3` → «توقّف قليلًا: تذكّر الكلمة ثم أعد قراءتها، أو اكشفها.» visible.
  - `it('falls back to manual mode when the microphone is refused')` — phase `off`, offReason mic → the sentence is said and «سجّل صوتي» is back.
  - `it('cancels the take when the session is closed')` — press the close button during `on` → mocked `cancel` called once.
- [ ] **Step 2:** Run `npx jest tests/screens/sessionListen.test.tsx` — FAIL.
- [ ] **Step 3:** Implement `ListenDock.tsx` and the Session wiring.
- [ ] **Step 4:** Run tests + typecheck — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Hifz session: listening mode in test mode"`

### Task 6: Results summary and sheet

**Files:**
- Create: `src/tasmee/results.ts` (pure)
- Create: `src/hifz/ui/listen/ResultsSheet.tsx`
- Test: `src/tasmee/__tests__/results.test.ts`

**Interfaces:**
- Consumes: `TakeResult` (Task 4), `explainWord`, `explainTajweed`, `AI_NOTE`, `COVERAGE_NOTE`.
- Produces: `summarize(t: TakeResult, n: { suraName(g: number): string; ayahNo(g: number): number; pages: number; tokName(id: number): string }): Summary` with
  `type Summary = { title: string; lead: string; groups: { kind: 'hifz' | 'letters' | 'madd'; title: string; items: Item[] }[]; clean: boolean }` and `type Item = { k: number; word: string; reason: string; place: string }`.
- Copy (exact, spec §5.2):
  - title: all words read and no item → «أحسنت، أتممت التسميع»; all read with items → «أتممت التسميع»; stopped early → «توقفت عند {سورة}، الآية {n}» (the last read word's ayah, Arabic-Indic digits via `ar()` from `src/hifz/model/words`).
  - lead: whole passage read → «قرأت {n} صفحات من حفظك.» with proper agreement («صفحة واحدة»، «صفحتين»، «٣ صفحات»، «١١ صفحة»); stopped early → «قرأت {n} كلمة من {N}.» with the same agreement rules for كلمة.
  - group titles: «أخطاء في الحفظ ({n})», «يُرجَّح خطأ في النطق ({n})», «يُرجَّح خطأ في المد ({n})»; only non-empty groups, in that order.
  - hifz reasons: skipped «تركتها»; wrong «قرأت كلمة أخرى مكانها»; peeked «كشفتها»; slipped then re-read correctly «تعثّرت فيها ثم صحّحتها».
  - letters/madd reasons: the `explainWord` / `explainTajweed` sentence (already starts «يُرجَّح»).
  - place: «سورة {name}، الآية {n}».
  - clean body: «لم يظهر خطأ في ما قرأت.»
- Sheet buttons: «أعد التسميع», «راجعها في الصفحات» (when not clean) or «تم» (clean); footnote = `AI_NOTE` then `COVERAGE_NOTE`.

- [ ] **Step 1: Write the failing tests:**
  - `it('a clean full take says well done')` → title «أحسنت، أتممت التسميع», `clean`, groups `[]`.
  - `it('stopping early names where the student stopped and counts read words only')` → title «توقفت عند سورة قريش، الآية ٣», lead «قرأت ١٠ كلمات من ١٧.», unread words produce no item.
  - `it('groups mistakes in the student\'s words')` → one skipped, one orange, one blue → titles «أخطاء في الحفظ (١)», «يُرجَّح خطأ في النطق (١)», «يُرجَّح خطأ في المد (١)»; the skipped item's reason «تركتها», place «سورة قريش، الآية ٢».
  - `it('counts pages with Arabic agreement')` → 1 «قرأت صفحة واحدة من حفظك.», 2 «قرأت صفحتين من حفظك.», 3 «قرأت ٣ صفحات من حفظك.», 11 «قرأت ١١ صفحة من حفظك.»
  - `it('no English leaks into the summary')` → every string matches `/^[^A-Za-z]*$/`.
- [ ] **Step 2:** Run `npx jest src/tasmee/__tests__/results.test.ts` — FAIL.
- [ ] **Step 3:** Implement `results.ts` and `ResultsSheet.tsx` (bottom sheet in the hifz kit style; rows: the word large in its colour, reason, place).
- [ ] **Step 4:** Run tests + typecheck — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Tasmee: results summary and sheet in plain Arabic"`

### Task 7: Review on the pages

**Files:**
- Create: `src/hifz/ui/listen/ReviewStrip.tsx`, `src/hifz/ui/listen/WhySheet.tsx`
- Modify: `src/hifz/ui/screens/Session.tsx` (review mode: mask colours, strip, dock)
- Test: `tests/screens/listenReview.test.tsx`

**Interfaces:**
- Consumes: `Summary`, `Item` (Task 6), `TakeResult` (Task 4), looks (Task 3), `listenFrom(a, b, g)` (existing reciter in Session.tsx).
- Behaviour (spec §5.3): mask set from the verdict — hifz items `'red'`, letters `'orange'`, madd `'blue'`, unread `'faint'`, others `'plain'`. Strip: «الملاحظة {k} من {n}», the word, «لماذا؟», prev/next arrows that move across pages (`change({ p, g })`). Tapping a coloured word opens the same Why sheet. Why sheet: word, group title, place, reason, «اسمعها بصوتك» (plays the take from `wordStartMs[k] - 300` ms, hidden when there is no take audio per Task 1), «اسمع القارئ» (`listenFrom(a, b, g)`), then `AI_NOTE`. Dock in review: «النتيجة» (reopen sheet), «تسجيلك» (only with take audio), «أعد التسميع», main «أتممت» (review/test) or «حفظته» (new) → the existing `testOver()` path.

- [ ] **Step 1: Write the failing tests:**
  - `it('walks the notes across pages')` — 3 items on pages 1 and 2 → «الملاحظة ١ من ٣»; press next twice → «الملاحظة ٣ من ٣» and the page shown is 2.
  - `it('explains a word with the AI note')` — press «لماذا؟» → the reason text and «تنبيه آلي وقد يخطئ؛ والمرجع المصحف والشيخ.» visible.
  - `it('hides «اسمعها بصوتك» without a take recording')`.
- [ ] **Step 2:** Run `npx jest tests/screens/listenReview.test.tsx` — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests + typecheck — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Hifz session: review the take's notes on the pages"`

### Task 8: Keep the result on the phone; Done screen additions

**Files:**
- Create: `src/tasmee/keep.ts`
- Modify: `src/hifz/ui/screens/Done.tsx` (headline area and the «أضف تفاصيل» fold)
- Modify: `src/hifz/recording/ui.tsx` (`RecBox`: a «ملاحظات التسميع» link when a kept result exists)
- Test: `src/tasmee/__tests__/keep.test.ts`, `tests/screens/doneListen.test.tsx`

**Interfaces:**
- Consumes: `TakeResult`, `summarize`, `ResultsSheet` (Tasks 4, 6), `toggleStumble(g, quiet)`, `stumbled(docs, g)` (existing).
- Produces (`keep.ts`): `keepResult(id: string, t: TakeResult): Promise<void>`, `readResult(id: string): Promise<TakeResult | null>`, `dropResult(id: string): Promise<void>`; files at `${FileSystem.documentDirectory}tasmee-results/${id}.json`; `id` = the recording id when the take was recorded (Task 1 pass), else the session event id. `dropResult` is called wherever a recording is deleted (`remove` in `src/hifz/recording/files.ts` callers).
- Done screen (spec §5.4), only when a result exists for this session:
  - a line «ملاحظات التسميع: {n} في الحفظ، {m} في النطق، {o} في المد» (zero parts left out; all zero → «ملاحظات التسميع: لم يظهر خطأ») that opens `ResultsSheet`;
  - in «أضف تفاصيل»: button «أضف مواضع أخطاء الحفظ إلى تعثّراتي» — on press, `toggleStumble(g, true)` for each distinct ayah of the hifz items (`slips` + peeked) that is not already `stumbled`, then `say('أُضيفت {n} مواضع إلى تعثّراتك')` with agreement; the button hides after use. Nothing is added without the press.
  - rating, peeks, notes, later: unchanged; never preselect a rating.

- [ ] **Step 1: Write the failing tests:**
  - `keep.test.ts`: `it('keeps and reads back a result')`; `it('a missing result reads as null')` (mock `expo-file-system`).
  - `doneListen.test.tsx`: `it('adds stumbles only when the student asks')` — render Done with a result of 2 hifz ayat → `toggleStumble` not called; press «أضف مواضع أخطاء الحفظ إلى تعثّراتي» → called for both ayat, not for an ayah already stumbled.
  - `it('shows the notes line and opens the results')` → «ملاحظات التسميع: ١ في الحفظ، ٢ في النطق» then press → the sheet title visible.
  - `it('leaves the rating empty')` → no rating chip selected.
- [ ] **Step 2:** Run both test files — FAIL.
- [ ] **Step 3:** Implement; call `keepResult` from Session when `finish()` resolves.
- [ ] **Step 4:** Run tests + typecheck — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Tasmee: keep the result with the take; notes line and explicit stumbles on Done"`

### Task 9: «مواضع عشوائية» and the new-memorization entry

**Files:**
- Modify: `src/hifz/ui/screens/Session.tsx` (spot sessions and `testOver` for `k === 'new'`)
- Test: `tests/screens/sessionListen.test.tsx` (extend)

**Interfaces:** Consumes everything above; produces no new names.
- Random spots: one `useListen(a, b)` take per spot (the spot's own range); the results sheet after each spot's «انتهيت»; moving to the next spot starts a fresh take.
- New memorization: «سمّع» tool → listening → results → back to the session with the existing hint «إن أتقنته فاضغط «حفظته»، أو أعد التسميع.» (`setTold(true)`), not the Done screen.

- [ ] **Step 1: Write the failing tests:** `it('each random spot gets its own take')` (the mocked `useListen` receives the second spot's range after moving on); `it('new memorization returns to the session after the results')` (the hint text visible, Done not rendered).
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests + typecheck — PASS.
- [ ] **Step 5: Commit** — `git commit -m "Hifz session: listening for random spots and new memorization"`

### Task 10: Clean up, device check, release list

**Files:**
- Delete: `src/tasmee/__tests__/zz-eval.test.ts`, `src/tasmee/__tests__/zz-batch.test.ts`, `app/(student)/hifz/tasmee-lab.tsx`
- Modify: `modules/quranlab-tasmee/index.ts` and the Kotlin module (remove lab-only `runFiles`, `saveTake` and their helpers; keep `diagnose`)
- Modify: `docs/superpowers/specs/2026-12-24-tasmee-ai-session-design.md` (§7 answers, §8 release list)

- [ ] **Step 1:** Delete the files and lab-only native functions; remove any route/link to `hifz/tasmee-lab` (`grep -rn "tasmee-lab" app src`).
- [ ] **Step 2:** Run `npm run typecheck` and `npm test` — expect clean / all pass. Run `npx jest src/tasmee` — all pass.
- [ ] **Step 3:** Build the release APK (`lab_build.ps1` recipe, app id per the build) and on R5CX10P3BPL check, writing the result of each into spec §7: a 3-page review take (Quraysh → al-Ma'un) — words appear, page turns by itself, one deliberate skip vibrates once and shakes, results sheet copy, review strip across pages, «اسمعها بصوتك» seeks near the word; vibration does not create a false slip; a woman account and a guest never see QuranLab's sheet; the readout time on 3 pages (if > 3 s, note it — spec §5.6).
- [ ] **Step 4:** Write the release list in spec §8: `app_config` row `tasmee_ai` on staging then prod (owner approval), store build (native change), privacy policy line (audio stays on the phone; QuranLab telemetry), data-safety form.
- [ ] **Step 5: Commit** — `git commit -m "Tasmee: remove the lab, record the device check and release list"`
