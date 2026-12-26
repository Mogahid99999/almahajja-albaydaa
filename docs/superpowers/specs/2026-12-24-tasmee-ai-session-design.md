# Smart tasmee' inside the hifz session — design

Status: approved by the owner on 2026-12-24 (UX). Prototype: `App/_work/tasmee-ux/index.html` (served locally),
earlier online version ( «التسميع الذكي — تجربة الطالب»). Branch: `feature/tasmee-ai`.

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
  build, not OTA. Android and iPhone (§7.7).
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

### Neutrality (owner, 2026-12-26: «إذا أخطأ الطالب لا نجامل»)

- A mistake heard is told, whoever complains; an app fault is told as an app fault. A complaint is judged from the sounds in the report.
- A change that removes false notes must not find fewer of the known mistakes: `scripts/tasmee/sim/notes.test.ts` (21 of 28 on 2026-12-26) and `clean.test.ts` are run before and after.
- Leniency is not raised, and a word is not exempted, because of complaints alone.
- «يُرجَّح» is kept where the engine is not certain.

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
- Feature check: `src/hooks/useTasmeeAi.ts` — not the web, the module supports the device, and `app_config.tasmee_ai`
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

### 7.1 After the owner's first voice test (2026-12-24)

Changed on his notes; where this differs from §5, this is what is built.

- **Words appear strictly in order.** A slip stops the student at that word and nothing after it appears until he
  reads it or has it revealed; what he had already read after it then appears by itself (`live.ts` `step`). A word
  counts as left out only when a later word was said after the word before it and after the last stop or reveal
  (`LiveState.floor`, the take's clock + 400 ms), so going back to read a left-out ayah is not stopped again on the
  way. Dock copy: «توقّف: تذكّر الكلمة واقرأ من عندها، أو اكشفها.»
- **Start of listening is the student's setting** (`prefs.listenGo`, settings › «التسميع»): `'tap'` (default — the
  text is hidden and the app waits for «ابدأ») or `'auto'` (as first built). My call on the default: the microphone
  does not open unasked.
- **Results by ayah.** Memorization words of one ayah that follow one another and went the same way are one note
  («تركت ٣ كلمات», «تركت الآية كلها», «كشفت كلمتين»); a run longer than four words shows its two ends. In the sheet
  each kind lists its notes under the ayah, named once (`results.ts` `byAyah`). The review walks these notes.
- **Review strip** is two straight lines: kind · «الملاحظة k من n», then the word, what happened, and an info mark;
  the whole middle opens the note.
- **The reciter in a note**: «اسمع الآية من القارئ» asks for the list of reciters itself (`recite/once.ts`
  `hearAyah` — the note's sheet never mounted the listening bar, so the button did nothing), recites the ayah once
  whatever the repeating is set to, and says so when it cannot. The reciters' files are cut by ayah: a word alone
  cannot be played without word timings per reciter, which do not exist.
- **Copy**: «شيخ», not «الشيخ» («…واعرض قراءتك على شيخ»).
- **Not changed, by decision**: orange (vowel / letter) stays after «انتهيت». It comes from Quran Lab's readout,
  which judges a whole take; while reciting the model's last sounds are still being revised.
- **Test builds only**: `EXPO_PUBLIC_TASMEE_DUMP=1` makes `useListen` write each take to the phone's log
  (`TASMEE_DUMP` lines: chunks, every step, the final marks) so a report from the field can be replayed. Never set it in a store build.
- Open: the owner left out «about two words» and the sheet showed one. Not reproduced: on the 68 single words
  removed from earlier clean takes the follower marks 66 as left out. The dump above is there to catch the next one.

### 7.2 After the owner's second note (2026-12-24)

Where this differs from §7.1, this is what is built.

- **Holding back is the student's setting** (`prefs.listenHold`, settings › «التسميع» › «إذا تركت كلمة أو آية»),
  off by default. Off — what the owner asked to be the default: the words he reads go on appearing; a word or ayah
  left out stays hidden, the phone vibrates once for it, and it is red in the results. On: nothing after the word
  appears until he reads it or has it revealed (§7.1).
- **Holding back is strict.** What he said after the stop does not count: once he reads the word he must read on
  from it, and only what he reads from then on appears (`live.ts`: a word counts only if heard after
  `LiveState.floor`, which a stop or a reveal moves to that moment).
- **Vibration is the student's setting** (`prefs.listenBuzz`): `'once'`, or `'again'` — it vibrates again each time
  he goes on reading something else while stopped at the word (three sounds or more, and not sooner than 1.2 s after
  the last vibration; never while the word itself is being read). My reading of the owner's note: choosing «لا يظهر
  ما بعدها حتى أقرأها» sets it to `'again'`, choosing the default mode sets it to `'once'`; he can change either after.
- **The reciter begins near the word.** «اسمعها من القارئ» plays the note's ayah from two words before the note's
  word (`results.ts` `leadIn`, `recite/once.ts` `hearAyah(g, from)`); a note within the ayah's first two words plays
  the whole ayah («اسمع الآية من القارئ»). The reciters' files have no place for each word: the place is reckoned
  from the share of letters before it, less 5 % of the ayah — an estimate, which is why it begins early.

- **The left-out word itself is a setting too** (`prefs.listenLeft`, asked only when holding back is off): `'red'`
  (default — «مثل زمان»: it appears in its place at once, in red, and nothing more is asked of it; `LiveWord`
  `'missed'`) or `'hidden'` (it stays hidden, he may go back and read it, red after «انتهيت»). With `'red'` the
  vibration is once by nature, so the vibration question is shown only when the word stays hidden.
- **Settings › «التسميع»** is a list of questions, each with its answers as rows with a line of explanation
  (`Settings.tsx` `Choice`); the fold's line says the two main choices.

### 7.3 After the owner's later notes (2026-12-24): defaults, and the app's voice

Where this differs from §7.1 and §7.2, this is what is built.

**Defaults and removals (owner's decisions)**

- **Holding back is now the default** (`listenHold: true`, «أتوقف حتى أقرأها»), with repeated vibration
  (`listenBuzz: 'again'`). «أكمل القراءة» is the other choice; picking either sets the vibration (again / once) and
  the number of opening words (1 / 3), and he can change them after.
- **`listenLeft` is gone.** In «أكمل القراءة» a left-out word always appears in its place in red.
- **«سمّع دون استماع» is removed** from the session. While listening is being prepared the button is «إلغاء».
- **An attempt is an utterance**, not a count of sounds: sounds that begin after a pause of 450 ms, judged once he
  has been quiet 900 ms or has gone on 3 s. One attempt per utterance, for the vibration and for the voice alike
  (`live.ts` `step` returns `tried`).

**The app's voice — TRIAL, not for release** (`src/tasmee/say.ts`, `useListen` `Voice`)

The idea is the owner's friend's: the app opens for the student the way a sheikh does, so he can review hands-free.
First version: screen on.

- **Opening (الاستفتاح).** After a silence (`listenOpenSecs`, default 20 s; 10–90) the app says the next word(s)
  he is waiting at (`listenOpenWords`, 1–15; each further opening at the same place says one more word).
- **Spoken correction.** In hold mode, after `listenFixTries` failed attempts at the word (default 3; 1–10) the app
  says it, and says it again on every failed attempt after that; the word stays hidden and required. In «أكمل
  القراءة» it says the word at the first mistake.
- **A word the app said is a memorization mistake** in the results: «سكتَّ عندها ففُتح عليك» or «أخطأت فيها
  فصحّحها لك التطبيق» (owner agreed).
- **Each word is its own recording**, spoken alone with a stop on it, so nothing is cut out of connected recitation
  — the owner's criterion is correct waqf and correct pronunciation. Considered and set aside: cutting phrases from
  a reciter between his real pauses (shortest found over 44 timed recordings: about 6 words / 13 s, al-Husary
  al-Mu'allim) — too long for an opening.
- **Rights: cleared.** The word recordings belong to مركز تفسير للدراسات القرآنية. By the owner's account they
  answered his request on 2026-12-24 and allow the use, the re-encoding and keeping the files on our server; the
  owner holds their reply. The voice is offered wherever the build knows our audio server (`env.hifzAudioUrl`);
  the trial address `EXPO_PUBLIC_TASMEE_WBW_URL` is gone.
- **On our server, as page packs** (`scripts/hifz/words/README.md`, `src/tasmee/words.ts`): each word re-encoded
  to one-channel AAC at 64 kb/s (the source is 192–320 kb/s stereo of one voice), and a pack per mushaf page
  holding the words of the ayat that begin on it, with an index of sizes and checksums. Built on the server itself
  (the owner's line is weak). The app cuts a word out of its pack when it is to be said.
- **Without a connection.** The packs of the passage are fetched when a tasmee' begins. In the settings one fold,
  «التنزيلات», holds both downloads (owner's choice, 2026-12-24): a juz, a sura or the whole mushaf is chosen once,
  then two ticked items with their sizes («تلاوة القارئ», «كلمات الاستفتاح والتصحيح»), one button with the total,
  one progress for both, and below what is on the phone with a delete for each kind. «نزّل هذا المقطع» stays in the
  session's listening sheet. A word that is neither on the phone nor to be had within 8 s is passed over.
- **Source numbering.** The source's files are numbered by the word's place in the ayah; the numbers in the Quran.com
  API's `audio_url` are others and are not followed. Seven ayat are cut into words differently from our text and are
  matched by letters (`scripts/hifz/words/README.md`).
- **Audio focus.** The player must use `interruptionMode: 'mixWithOthers'`: the engine stops hearing for good when
  another player takes audio focus (seen on the phone: nothing appeared after a correction).
- While the app speaks, what the microphone hears is not followed.

**Crash on cancelling** (three times on the owner's phone): the engine ends its streams with «the take was
cancelled», which the native module did not catch. The module now stops its own collectors first and catches the
error. Not yet confirmed on the phone.

**Saving a recording (owner's note):** «احفظ نسخة» opened the share sheet. On Android it now puts the recording in
the app's folder on the phone (asked for once if never chosen), with no other app in between; on an iPhone, which
has no such folder, it is still handed to the app the student picks.

**Not yet checked by voice:** word numbering against the recordings outside al-Fatiha, the voice in a car,
opening over more than one page.

### 7.4 After the testers' reports on v8 (2026-12-25)

Measured with `scripts/tasmee/sim/` on six reciters and on the testers' own logged takes.

- **Short words.** «Heard as itself» (added in v5) asked for every consonant of a short word and stopped good
  readers: 6 of 264 correctly read ayat. A word of one or two consonants may now lose one when nothing foreign was
  heard with it: 2 of 264. The cost: a short word really left out is caught 88.9% of the time, before 94.7%.
- **A pronunciation note needs both hearings** (`judge.ts` `heardToo`), except on the vowel that ends a word. The
  testers' notes fell from 47 to 30; of the owner's 28 known mistakes 21 are found, as before.
- **After the app's voice** the microphone counts 250 ms sooner, and a repeat whose last sound was not heard is
  weighed once he is quiet (`live.ts` `near`). The word stays red.
- **«أطلت المد الطبيعي» needs the vowel heard long live** (200 ms and more; `judge.ts` `DRAWN_MS`). Vowels really
  drawn were heard for 400–1400 ms, all others for 80 at most. All 7 such notes of the testers were false and go;
  the owner's deliberate ones stay (in v10).
- **How a word was joined** (`judge.ts` `joining`): no note on a last vowel when the next sound came in the next
  40 ms, nor on several sounds lost in a row at the start of speech («الٓمٓ»).
- **Remote fixes**: testers' builds from v11 take updates from our own server under their own runtime name
  (`scripts/ota/publish.mjs --test tajriba-N`); native changes need a new APK with a new name.

### 7.5 Later the same day (v11.2)

- **The استعاذة** in its forms, and the basmala where it is not an ayah of the passage, are taken out of what was heard
  (`opening.ts`), at the start or after a pause. Nothing is taken from 264 ayat of six reciters.
- **Speed.** Each result re-aligned everything in view, so words came later as a take grew. Only new sounds are worked
  out now (`FollowMemo`): on a PC 30 ms → 1 ms per result in the last quarter of a long take; same results.
- **A stop drawn beyond six counts** is a madd note (`judge.ts` `overdrawn`): 36 short vowels and 3 s at least.

- **Updates start by themselves** (v11.4, `src/lib/autoUpdate.ts`): on coming back to a main screen, or when ready within
  20 s of opening on Home; never over a recitation, a quiz, a live lesson, a form, playback or a download.

### 7.6 Control and measurement from the dashboard (0195, 2026-12-25; on production with the feature off)

- **Settings** (`tasmee_config`, append-only: the last row is in force, the rest are the history). On/off, share of
  accounts, the consent window, receiving reports, leniency 0–2, kinds of notes, exempted words, phones (model, memory,
  app version), five texts. Read on the phone by `src/tasmee/remote.ts`: a wrong value becomes the app's own, the last
  answer holds offline, and the feature is off until a first answer. A take under way is never cut by a change.
- **Two separate things.** Usage (`tasmee_days`, everyone, numbers only) in «القرآن الكريم»; improvement reports
  (`tasmee_reports`, only who agreed, a random install number, no account, no name, no sound) in «تحسين التسميع الذكي».
- **Failures and measures** (owner 2026-12-25): who agreed also sends failures of the app (`crash.ts`: kind 3, why `crash`, with the take under way; Android faults 4–7) and the engine's measures behind the verdict (`x.m`, `x.marks`). Shown in «الأعطال» of the dashboard. No migration.
- **Consent** (`ShareSheet`): once; «أشارك» is the main button, «لا أشارك» underlined text below it (owner); the feature is the same either way, changeable in the settings. What
  is sent is written in the app, not in the dashboard. Who does not share may still send one complaint.
- **Nothing is deleted** from the reports (owner), and withdrawing the window touches no data.
- **Leniency measured** on six reciters, degrees 0/1/2: false stops in 2/1/1 of 264 ayat; words left out and caught, short
  89/89/89 %, longer 96/96/96 %. Not measured: a word read with only a letter missing, which degrees 1 and 2 may let pass.
- **Gradual updates**: `activate.mjs --percent N`. Live on the update server.

### 7.7 iPhone (2026-12-25: builds for the Simulator, EAS build 2a9c15df; NOT run anywhere, no device/Release build yet)

- `modules/quranlab-tasmee/ios`: the same names and shapes as the Android module, so `src/tasmee` is one code. SDK 4.1.1
  (Swift package). `Readout.swift` = `Readout.kt`: change both together.
- **Our own microphone** (`MicCapture.swift`, `model.session()` + `push`), not the SDK's `listen()`: that one sets the
  audio session to record only and leaves it so, against the voice recording beside it and the words the app says.
  `src/tasmee/micMode.ts` sets one shared mode before the take and gives playing back after it. An input that stops is
  opened again and the gap filled with silence.
- Recording silences vibration on iPhone unless allowed: allowed in `MicCapture.open` and before each `buzz`.
- `plugins/withQuranLabTasmee.js`: the key into Info.plist, the package into the app target. `QURANLAB_KEY_IOS` (store,
  EAS variable; its absence stops the build), `QURANLAB_KEY_IOS_DEV` (other builds, the Simulator).
- App Attest entitlement (app.json): Quran Lab refuses the model to an app registered since 2026-11-23 without it. The
  App ID needs the capability and a new provisioning profile.
- To check on a real iPhone: following, the stop's vibration, the recording beside the take, «فُتح عليك» without losing the
  microphone, a call, headphones in and out, leaving the app, a lecture's sound after a take, delay and heat.

## 8. Before release (each needs the owner's approval)

- Keep the written QuranLab reply on file (owner holds it); this document follows the owner's summary of it.
- Migration 0195: on production, off; an admin turns it on after the build is out (§7.6).
- A store build (native code; not an OTA update), with the production key SHA-256 registered at Quran Lab.
- Privacy, DONE 2026-12-25: published on almahajja.app/privacy; the data-safety form: `docs/STORE-DATA-SAFETY.md`.
- Privacy policy: the recitation is heard on the phone, the recording and the notes stay on it; Quran Lab's usage
  totals; our own usage figures and the improvement reports of who agrees (§7.6); the optional sharing question shown to men only. Data-safety form to match.
- iPhone: written, never compiled or run (§7.7): its key, a build, then a test on a real iPhone.
- `EXPO_PUBLIC_TASMEE_DUMP`, `_REPORT` and `_BUILD` must not be set (see §7.1).
- Keep مركز تفسير's written reply on file (owner holds it); credit them where the app lists its sources.
