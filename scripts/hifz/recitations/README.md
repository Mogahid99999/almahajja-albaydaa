# التلاوات

ملف لكل صفحة من المصحف عند كل قارئ، ومعه فهرس يحدد موضع كل آية. صوت كل آية هو إطارات ملفها في المصدر كما هي، ومعها الإطار الذي يمنع الفاصلة بين آيتين.

## القائمة (`catalog.json`)

كل ما يعرفه التطبيق عن القراء يأتي من هذا الملف على الخادم. لا اسم قارئ في شيفرة التطبيق.

```json
{ "v": 1, "default": "muaiqly", "reciters": [
  { "id": "muaiqly", "name": "ماهر المعيقلي", "riwaya": "حفص عن عاصم", "source": "EveryAyah.com",
    "version": "1", "enabled": true, "kbps": 64, "bytes": 612000000, "index": { "bytes": 103026, "md5": "…" } } ] }
```

| ما تريده | ما تغيّره |
|---|---|
| إضافة قارئ | ارفع مجلده `‏<id>/<version>/`، ثم أضف سطره إلى القائمة |
| إيقاف قارئ | `enabled: false`. من اختاره ينتقل إلى الافتراضي |
| تصحيح آية | ارفع `version` جديدة كاملة، ثم غيّر سطره. لا يعيد الهاتف إلا تنزيل الصفحات التي تغيّرت |
| الترتيب والاسم والافتراضي | ترتيب الأسطر، و`name`، و`default` |

- يرى التطبيق التغيير عند فتح التلاوة، وبحد أقصى مرة كل عشر دقائق. لا إصدار ولا OTA.
- `id` لا يتغير ولا يُعاد استعماله. السطر الذي لا يفهمه إصدار قديم من التطبيق يتجاوزه وحده، فتجوز إضافة حقول جديدة.
- تُرفع القائمة آخر شيء دائمًا.

## الخطوات

1. أضف القارئ إلى `reciters.json`، ونزّل `https://everyayah.com/data/<folder>/000_versebyverse.zip` وفكّه في `<workDir>/src/<folder>/mp3`.
2. `node scripts/hifz/recitations/survey.mjs <workDir>/src/<folder>/mp3`: النواقص والصيغ.
3. إن قال البناء إن الملفات `says nothing of its silent ends` (كالدوسري): `resplit.mjs <workDir>/src/<folder> <ffmpeg.exe>`، ثم `"resplit": true` في `reciters.json`.
4. `node scripts/hifz/recitations/build.mjs <workDir> --ffmpeg <ffmpeg.exe> <id>`
5. `node scripts/hifz/recitations/verify.mjs <workDir> --ffmpeg <ffmpeg.exe>`: كل قص، وكل بصمة، وفك الصوت كله، والآيات التي تخالف مدتها بقية القراء. هذه الأخيرة تُسمع واحدة واحدة.
6. استماع مختص بقائمة [HIFZ-RECITATION-REVIEW.md](../../../docs/HIFZ-RECITATION-REVIEW.md).
7. الرفع بموافقة المالك.

ملفات العمل الحالية في `hifz-recitations` بجانب المستودع، ولا تدخل Git.

## الترخيص

المصدر EveryAyah (Verse By Verse Quran) برخصة «نسب المصنف، غير تجاري» CC BY-NC 2.5 (كما في صفحة ترخيصهم المؤرشفة عام 2012). يلزم ذكر المصدر، وهو ظاهر تحت اسم القارئ في التطبيق. ولا يجوز وضع التلاوات خلف أي مقابل مالي.
