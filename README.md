# زمردة — حزمة مشروع أندرويد (Offline-first)

> **ملاحظة مهمة:** منصة Google AI Studio لا تُصدر ملف `APK` ثنائي جاهز للتثبيت مباشرة. تم تنظيم هذه الحزمة بحيث تكون **جاهزة فوراً للتمرير إلى Android Studio أو Capacitor أو GitHub Actions** لإنتاج ملف APK باسم رسمي **زمردة**.

## بنية الحزمة

- `android/` — مشروع أندرويد الأصلي الكامل (Kotlin + Gradle)
  - `app/src/main/AndroidManifest.xml` — الاسم الرسمي `android:label="زمردة"` مع صلاحيات الظهور فوق التطبيقات وخدمة الخلفية وقائمة التطبيقات والإنترنت للتفعيل فقط.
  - `app/src/main/java/com/zamurrada/app/ArabicEvaluator.kt` — محرك التصحيح الإملائي والتلوين والتطبيع والتلميحات (مطابق 100% لنسخة الويب).
  - `app/src/main/java/com/zamurrada/app/OverlayForegroundService.kt` — خدمة الخلفية المستمرة (`Foreground Service`) لعرض السؤال فوق الألعاب المختارة حتى بعد إغلاق كل النوافذ.
  - `app/src/main/java/com/zamurrada/app/MainActivity.kt` — الواجهة المحلية `Offline-first` مع جسر `ZamurradaAndroid`.
  - `app/src/main/java/com/zamurrada/app/BootReceiver.kt` — استعادة التشغيل التلقائي بعد إعادة تشغيل الهاتف.
  - `app/src/main/res/` — جميع مقاسات الأيقونة المقصوصة 1:1 (`mipmap-mdpi/hdpi/xhdpi/xxhdpi/xxxhdpi`، `ic_launcher_round.png`، `drawable/ic_launcher_foreground.png`، `mipmap-anydpi-v26/`).
- `capacitor.config.ts` / `capacitor.config.json` — إعدادات Capacitor باسم `appName: "زمردة"`.
- `scripts/generate-android-icons.sh` و `scripts/generate-android-icons.py` — سكربتا قص الحواف البيضاء وتوليد مقاسات الأيقونة بدون تغيير التصميم أو إضافة نصوص.
- `src/` — الواجهة العربية المتكاملة ومحرك التصحيح الإملائي (`src/lib/arabicEvaluator.ts`).
- `server.ts` — خادم التحقق من أكواد التفعيل وإصدارها من لوحة المدير وتصدير حزمة ZIP.
- `.github/workflows/build-apk.yml` — مسار بناء APK تلقائي عبر GitHub Actions.

## خطوات بناء ملف APK (3 خطوات)

1. نزّل الحزمة من زر **تنزيل حزمة المشروع الكاملة (ZIP)** داخل تبويب **الحزمة والتصدير** وفكّ ضغطها.
2. نفّذ:
   ```bash
   npm install
   npm run build
   mkdir -p android/app/src/main/assets/public
   cp -r dist/* android/app/src/main/assets/public/
   ```
3. افتح مجلد `android/` داخل **Android Studio** واضغط **Build → Build Bundle(s) / APK(s) → Build APK(s)** (أو ارفع المشروع إلى GitHub ليُبنى ملف `zamurrada-debug-apk` تلقائياً).

## إعادة توليد الأيقونة عند الحاجة

```bash
bash scripts/generate-android-icons.sh public/assets/aistudio/1797701673151_51b60f62.jpg
# أو باستخدام Python Pillow:
python3 scripts/generate-android-icons.py public/assets/aistudio/1797701673151_51b60f62.jpg
```

## متغيرات البيئة لخادم التفعيل (اختياري قبل النشر)

انسخ `.env.example` إلى `.env` وحدد:
- `ADMIN_PASSCODE` — كلمة مرور لوحة المدير لإصدار الأكواد (إن تُركت فارغة ستظهر شاشة إعداد كلمة مرور المدير عند أول فتح).
- `SESSION_SECRET` — مفتاح توقيع الجلسات والتراخيص المحلية.
