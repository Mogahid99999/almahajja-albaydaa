# almahajja-audio

خادم التلاوات: `https://audio.almahajja.app:8443`. ملفات ثابتة للقراءة فقط، في `/opt/almahajja-audio` على الخادم. لا يمر عبر Cloudflare، ولا يتصل بأي خدمة أخرى على الخادم.

| المسار | المحتوى |
|---|---|
| `files/catalog.json` | قائمة القراء. تُرفع آخر شيء |
| `files/<id>/<version>/` | 604 صفحات وفهرس لكل قارئ |
| `letsencrypt/` | الشهادة |

## نشر قارئ

ابنِ ملفاته وتحقق منها حسب [scripts/hifz/recitations](../../scripts/hifz/recitations/README.md)، ثم ارفع مجلده على دفعات صغيرة. دفعة واحدة كبيرة ملأت خط الإنترنت وقطعت الاتصال. قارن `md5sum` على الطرفين، واجعل الملفات مقروءة (`chmod -R u=rwX,go=rX`)، ثم عدّل `catalog.json`.

## الشهادة

من Let's Encrypt بالتحقق عبر DNS في Cloudflare. **التجديد آلي** منذ 19 ديسمبر 2026:

- `cloudflare.ini` في مجلد المشروع على الخادم (للمدير وحده، 600) فيه مفتاح Cloudflare محصور في نطاق `almahajja.app`.
- `renew.sh` (نسخته هنا) يشغّل `certbot/dns-cloudflare renew` ثم يعيد تحميل nginx.
- `/etc/cron.d/almahajja-audio-cert` يشغّله يوميًا 04:17، وسجله في `/var/log/almahajja-audio-cert.log`. لا يجدّد certbot إلا قبل الانتهاء بثلاثين يومًا.
- فحص يدوي: `./renew.sh --dry-run`. نسخة الشهادات قبل التحويل: `/root/almahajja-audio-letsencrypt-2026-12-19.tgz`.

إن أُلغي المفتاح في Cloudflare توقف التجديد؛ يُوضع مفتاح جديد بالصلاحية نفسها في `cloudflare.ini`.

## الحدود

512 ك.ب/ث للاتصال، و20 ملفًا معًا، وما زاد يُجاب بـ503 فيعيد التطبيق المحاولة بعد مهلة عشوائية. ربع نواة و64 م.ب ذاكرة. السجل لا يحوي عناوين الزوار.
