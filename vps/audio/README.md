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

صدرت من Let's Encrypt بالتحقق عبر DNS، وتنتهي في **17 مارس 2027**. التجديد يدوي الآن: لا يوجد على الخادم مفتاح DNS. ليصير آليًا يلزم مفتاح Cloudflare صلاحيته تعديل سجلات `almahajja.app` وحدها.

التجديد من مجلد المشروع على الخادم: `certbot certonly --manual --preferred-challenges dns -d audio.almahajja.app` داخل حاوية `certbot/certbot` مع `./letsencrypt:/etc/letsencrypt`، ثم يُضاف سجل TXT المطلوب `_acme-challenge.audio`، وبعدها `docker exec almahajja-audio nginx -s reload`.

## الحدود

512 ك.ب/ث للاتصال، و20 ملفًا معًا، وما زاد يُجاب بـ503 فيعيد التطبيق المحاولة بعد مهلة عشوائية. ربع نواة و64 م.ب ذاكرة. السجل لا يحوي عناوين الزوار.
