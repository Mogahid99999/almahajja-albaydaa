# Smart tasmee' inside the hifz session — design

Status: approved by the owner on 2026-12-24 (UX). Prototype: `App/_work/tasmee-ux/index.html` (served locally),
earlier version (artifact «التسميع الذكي — تجربة الطالب»). Branch: `feature/tasmee-ai`.

## 1. Intent

A student reciting from memory today hides the text, reveals words by hand, and grades himself. The owner wants
the app to *listen*: words appear as they are recited, memorization slips are caught on the spot like a sheikh
would, and after the take the student sees likely vowel/letter and madd mistakes, explained in plain Arabic.
It must feel like the real hifz session, not a separate tool, and it must never act as a ruling.

## 2. Goals, non-goals, anti-goals

Goals
- Listening built into the existing session screen (`src/hifz/ui/screens/Session.tsx`), reachable from every place
  that opens it in test mode: home «تسميع», «مواضع عشوائية», and the «سمّع» tool during new/review sessions.
- Multi-page passages: the page turns by itself as the student finishes it.
- Clear results: one sheet in student language, then a review of each mistake on the real pages.
- The student's self-assessment and plan stay exactly as today.

Non-goals
- No change to pair recitation (رفيق / live), exams, mutashabihat.
- No automatic rating, no automatic stumble marking, no change to strength/wird/schedule from model output.
- No web build of the engine (owner decided: test through the app, distributed by him).

Anti-goals (a failure even if it works)
- Presenting model output as authoritative (licence + owner): every orange/blue text says «يُرجَّح», with
  «ملاحظة آلية وقد تخطئ؛ والمرجع المصحف والشيخ».
- Any audio leaving the phone through our code.
- A woman or a guest ever seeing QuranLab's «share your recitations» sheet.
- Turning off the sharing sheet for signed-in men, or touching QuranLab's telemetry for anyone: only the
  exemption below is allowed.

## 3. Constraints

- Engine: QuranLab TajweedFormer 4.1.2 on-device (native module `modules/quranlab-tasmee`). Native change ⇒ store
  build, not OTA. Android only so far; iOS untested.
- Audience: **everyone** (men, women, guests). QuranLab granted an exemption on 2026-12-24 (owner's account of
  their reply): we may turn the sharing sheet off programmatically for women and for guests (gender unknown);
  usage telemetry stays on for all. Men keep the sheet as the SDK shows it (at most 3 asks per install, opt-in).
  The earlier men-only gate (2026-12-23) is withdrawn.
- Results (marks, readout) stay **on the phone only**, kept with the take's recording; nothing is sent to our
  server (owner 2026-12-24). No migration, no sync.
- A remote off-switch (app_config flag, same pattern as the hifz flags) gates the whole feature, because a store
  build cannot be pulled back by OTA. Creating it on prod needs the owner's approval at release.
- Offline: works with no network once the model is on the phone.
- Recording stays on the phone (existing recordings folder «تسجيلات التسميع»).
- Mushaf display: the session's own `MushafPage` (Madinah 15-line, simplified script, tajweed colours; «الصفحة» /
  «نص أكبر» / «آية آية»). The prototype's web font is a stand-in only.
- Known Android gotchas (hifz notes): Text colour `transparent` renders black — hide with opacity, as the existing
  hide mask does; Arabic words break on sub-pixel width loss — use the existing `Fit` / `WordBox`.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Listening inside the session screen, replacing «سجّل صوتي» | one screen, solves "too many screens" and "recording locks listen/repeat"; denser screen to design | **chosen** |
| B | A separate tasmee' screen | simpler layout; brings back the screen-hopping the owner disliked | rejected |

Mistake moment: **stop on a memorization slip** (vs carry on). Chosen: the phone vibrates (short, light), the hidden
word shakes; the student re-reads it or taps «اكشف كلمة»; either way the word is recorded red.

End of take: **colours help, the student decides** (vs model suggests a rating). Chosen.

## 5. The experience (decided)

### 5.1 Listening (session in test mode, AI on)
- Text hidden word by word (band at text height, not the full line box); the next expected word has a gold underline.
- Each word appears when recited correctly. Live colour during the take: none for correct words; red is recorded
  but the word shows plain after a correct re-read; a peeked word shows muted.
- On a memorization slip (follow: `wrong` / `skipped`): vibrate ~70 ms, shake the expected word, dock shows
  «توقّف قليلًا: تذكّر الكلمة ثم أعد قراءتها، أو اكشفها.» Listening continues; a correct re-read resumes.
- Dock: «يسمعك الآن · mm:ss», tools «اكشف كلمة», «اكشف آية», main «انتهيت». «سجّل صوتي» disappears (merged).
- Page turns automatically when the next expected word is on the next page; top bar shows «٢ من ٣».
- Orange/blue are NOT shown while reciting (they come from the readout after the take).

### 5.2 Results sheet (after «انتهيت»)
- Title: «أتممت التسميع» / «أحسنت، أتممت التسميع» (no issues) / «توقفت عند {سورة}، الآية {n}»; lead line
  «قرأت ٣ صفحات من حفظك.» or «قرأت {n} كلمة من {N}.» (proper Arabic number agreement).
- Groups, only those with items: «أخطاء في الحفظ (n)», «يُرجَّح خطأ في النطق (n)», «يُرجَّح خطأ في المد (n)».
  Each row: the word large in its colour, what happened («تركتها» / «قرأت كلمة أخرى مكانها» / «يُرجَّح أنك …»),
  place «سورة …، الآية n». No issues: «لم يظهر خطأ في ما قرأت.»
- Buttons: «أعد التسميع», «راجعها في الصفحات» (or «تم» when clean). Footnote: AI note + not checked
  (ghunna, ikhfa, idgham, tafkheem).

### 5.3 Review on the pages
- Pages coloured (red / orange / blue; unread words faint), swipe between pages.
- Strip above the page: «الملاحظة k من n», the word, «لماذا؟», prev/next arrows across pages.
- «لماذا؟» / tapping a coloured word: sheet with the word, kind, place, sentence from `src/tasmee/explain.ts`,
  «اسمعها بصوتك» (plays the take at that word — token times from the model) and «اسمع القارئ» (the selected
  reciter's audio for that ayah).
- Dock: «النتيجة» (reopen sheet), «تسجيلك», «أعد التسميع», main «أتممت»/«حفظته» → existing Done screen.

### 5.4 Done screen (`Done.tsx`) — two additions only
- A line «ملاحظات التسميع: …» that reopens the results sheet.
- In «أضف تفاصيل»: button «أضف مواضع أخطاء الحفظ إلى تعثّراتي» — adds the ayat of red words as stumbles only
  when pressed (owner approved explicit, not automatic).
- Everything else unchanged: rating optional and never preselected, peeks counted (incl. «اكشف كلمة» during
  listening), the take saved as the session's recording.

### 5.5 Other entries
- New-memorization session: «سمّع» → listening → results → back to the session with today's hint
  «إن أتقنته فاضغط «حفظته»، أو أعد التسميع.»
- Feature off (remote flag off, unsupported device, model not downloaded): today's behaviour exactly.
- «مواضع عشوائية»: NOT built. It is its own screen (`src/hifz/ui/screens/Random.tsx`, a self-rated quiz), not the
  session screen, so listening does not reach it; it stays as it is today until the owner asks for it.

### 5.6 Calls settled after the builder check (2026-12-24, mine unless noted)
- Listening hides the whole text (as test mode does today); the hide-level tool does not apply while listening.
  In «آية آية» / «نص أكبر» the view advances to the next ayah/stretch by itself, as pages do in «الصفحة».
- A word the student reveals with «اكشف كلمة» without a slip before it counts as a memorization mistake, shown
  as «كشفتها»; it is included by «أضف مواضع أخطاء الحفظ إلى تعثّراتي».
- The results sheet can be reopened from the Done screen and later from the take's recording card (results are
  stored next to the recording on the phone).
- If the readout takes noticeably long on three pages, the sheet shows «جارٍ فحص قراءتك…»; measure first, and
  only then consider judging in pieces during the take.
- QuranLab's sheet (men only) appears when the SDK decides; we do not move or time it.

## 6. Engine pieces already built (lab, uncommitted on `feature/tasmee-ai`)

- `src/tasmee/follow.ts` — live alignment of heard units to the passage; going back; last reading wins; red only
  with foreign consonants.
- `src/tasmee/judge.ts` — `planSegments` (wasl/waqf by pause, onset loss, repetition cuts) and `mergeVerdict`
  (orange = QuranLab per-site flag ≥ `ORANGE_FLOOR` 2, letter swaps ≥ `LETTER_SWAP_FLOOR` 3.3, dropped consonant
  only if missing from the heard text too; madd FIXED2/FREE; muttasil and qalqalah only when "experimental").
- `src/tasmee/explain.ts` — Arabic sentences (`explainWord`, `explainTajweed`, `AI_NOTE`, `COVERAGE_NOTE`).
- Native: `Readout.kt` (documented readout + `flag`), `QuranLabTasmeeModule.kt` (`judge`, `saveTake`, …).
- Measured: sheikhs 3524 words → 5 orange, 7 blue, 0 red false flags; owner's voice: vowel mistakes found
  reliably, close-letter swaps (ص/س، ح/هـ) usually missed (model limit).
- Lab screen `app/(student)/hifz/tasmee-lab.tsx` and the temporary tests `zz-*.test.ts` are not product code.

## 7. As built (2026-12-24)

- Words: `src/tasmee/engine.ts` `loadPassage(a, b)` maps each ayah's page words to the model's reference words
  (`ayahWords`): standalone marks («۞») ride with the word before them, the letters of the muqatta'at are several
  reference words on one page word.
- Long passages: `src/tasmee/live.ts` `Follower` follows inside a moving window (80 words behind, 40 ahead) and
  settles what is behind it; tests prove it equals the plain follow on a 300-word passage.
- A slip is believed (and the phone vibrates once, 70 ms) only after two results in a row say so.
- Sharing sheet: native `sharingOff()` = `TajweedSharing.setOn(false)` (consent «final», the SDK never asks again).
  Called for women and guests before the model is opened, and again after it when the SDK said «not offered yet».
  Never `setOn(true)`. For men nothing is called.
- Feature check: `src/hooks/useTasmeeAi.ts` — Android, the module supports the device, and `app_config.tasmee_ai`
  is not `'false'` (missing row or an error = on).
- The take's sound: recorded by the session's own recorder beside the engine, quietly; if it cannot record, the take
  goes on and «اسمعها بصوتك» / «تسجيلك» are not shown. The notes are kept on the phone beside the recording
  (`src/tasmee/keep.ts`, Documents/tasmee-results) only when a recording was kept, and go when it goes.
- The microphone permission is asked only when not yet granted; the system's question is not taken as leaving the app.
- Lab screen, temporary tests and lab-only native functions are removed.

Checked on the phone (R5CX10P3BPL, release build, al-Fatiha, no voice): listening starts by itself with «يسمعك الآن»
and the timer; the recorder and the engine run together (20 s recording saved); 19 s of silence gave no slip;
«اكشف كلمة» → results sheet → review strip → «لماذا؟» → Done with the notes line and the recording card.

Not checked yet (needs a voice, the owner's): words appearing while reciting, the vibration on a real slip and whether
it disturbs the microphone, the page turning by itself over several pages, where «اسمعها بصوتك» lands, the readout
time on three pages, and that a woman's or guest's account never sees Quran Lab's sheet (and a man's does).
Not built: the view advancing by itself in «نص أكبر» / «آية آية» is the page's own scroll to the awaited ayah only.

## 8. Before release (each needs the owner's approval)

- Keep the written QuranLab reply on file (owner holds it); this document follows the owner's summary of it.
- `app_config` row `tasmee_ai` (`'false'` turns the feature off remotely): staging, then production.
- A store build (native code; not an OTA update), with the production key SHA-256 registered at Quran Lab.
- Privacy policy: the recitation is heard on the phone, the recording and the notes stay on it; Quran Lab's usage
  totals; the optional sharing question shown to men only. Data-safety form to match.
- iOS: not built.
