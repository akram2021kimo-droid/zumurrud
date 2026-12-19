import { useEffect, useState } from 'react';
import { Download, FileCode2, FolderTree, Info } from 'lucide-react';
import { AppLogo } from './AppLogo';

const PACKAGE_FILES = [
  { path: 'android/app/src/main/AndroidManifest.xml', label: 'AndroidManifest.xml' },
  { path: 'capacitor.config.ts', label: 'capacitor.config.ts' },
  { path: 'capacitor.config.json', label: 'capacitor.config.json' },
  { path: 'android/app/src/main/res/values/strings.xml', label: 'values/strings.xml' },
  { path: 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', label: 'mipmap-anydpi-v26/ic_launcher.xml' },
  { path: 'android/app/src/main/java/com/zamurrada/app/OverlayForegroundService.kt', label: 'OverlayForegroundService.kt' },
  { path: 'android/app/src/main/java/com/zamurrada/app/ArabicEvaluator.kt', label: 'ArabicEvaluator.kt' },
  { path: 'android/app/src/main/java/com/zamurrada/app/MainActivity.kt', label: 'MainActivity.kt' },
  { path: 'android/app/src/main/java/com/zamurrada/app/BootReceiver.kt', label: 'BootReceiver.kt' },
  { path: 'android/app/src/main/java/com/zamurrada/app/ZamurradaApplication.kt', label: 'ZamurradaApplication.kt' },
  { path: 'android/app/build.gradle', label: 'android/app/build.gradle' },
  { path: 'android/build.gradle', label: 'android/build.gradle' },
  { path: 'android/settings.gradle', label: 'android/settings.gradle' },
  { path: 'android/gradle.properties', label: 'android/gradle.properties' },
  { path: 'android/gradle/wrapper/gradle-wrapper.properties', label: 'gradle-wrapper.properties' },
  { path: 'android/app/proguard-rules.pro', label: 'proguard-rules.pro' },
  { path: 'scripts/generate-android-icons.sh', label: 'scripts/generate-android-icons.sh' },
  { path: 'scripts/generate-android-icons.py', label: 'scripts/generate-android-icons.py' },
  { path: '.github/workflows/build-apk.yml', label: '.github/workflows/build-apk.yml' },
  { path: 'README.md', label: 'README.md' },
];

const MIPMAP_SPECS = [
  { name: 'mipmap-mdpi', px: 48, note: 'ic_launcher + round' },
  { name: 'mipmap-hdpi', px: 72, note: 'ic_launcher + round' },
  { name: 'mipmap-xhdpi', px: 96, note: 'ic_launcher + round' },
  { name: 'mipmap-xxhdpi', px: 144, note: 'ic_launcher + round' },
  { name: 'mipmap-xxxhdpi', px: 192, note: 'ic_launcher + round' },
  { name: 'drawable/ic_launcher_foreground', px: 432, note: 'Adaptive safe-zone' },
];

export function ExportPackageView() {
  const [selectedPath, setSelectedPath] = useState(PACKAGE_FILES[0].path);
  const [fileContent, setFileContent] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingFile(true);
    fetch(`/api/package-file?path=${encodeURIComponent(selectedPath)}`)
      .then((res) => res.json())
      .then((data) => {
        if (active) setFileContent(data?.content ?? '// تعذر تحميل الملف');
      })
      .catch(() => {
        if (active) setFileContent('// تعذر تحميل الملف');
      })
      .finally(() => {
        if (active) setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2922]">حزمة مشروع أندرويد — زمردة</h1>
          <p className="text-sm sm:text-base text-[#475D57] max-w-2xl">
            جميع ملفات المشروع مرتّبة وجاهزة للتمرير مباشرة إلى Android Studio أو Capacitor أو GitHub
            Actions، متضمنة الأيقونة المقصوصة 1:1 وكافة مقاسات mipmap.
          </p>
        </div>

        <a
          href="/api/export-zip"
          download="zamurrada-android-package.zip"
          className="h-12 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>تنزيل الحزمة الكاملة (ZIP)</span>
        </a>
      </div>

      {/* Honest AI Studio APK notice */}
      <div className="rounded-2xl bg-amber-50 border border-amber-200 px-5 py-4 flex items-start gap-3 text-sm text-amber-950">
        <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <strong>توضيح مهم حول ملف APK:</strong>
          <p>
            بيئة Google AI Studio لا تُصدر ملف <span className="font-mono dir-ltr">.apk</span> ثنائي
            مباشرة. لكن هذه الحزمة جاهزة تماماً للتحويل الفوري إلى APK باسم رسمي{' '}
            <strong>زمردة</strong> عبر Android Studio أو عبر مسار البناء التلقائي{' '}
            <span className="font-mono dir-ltr">.github/workflows/build-apk.yml</span> المرفق داخل
            ملف ZIP.
          </p>
        </div>
      </div>

      {/* Cropped icon & generated Android mipmap showcase */}
      <section className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <AppLogo size={68} className="rounded-2xl shadow-sm" />
            <div>
              <h2 className="text-lg font-bold text-[#0F2922]">أيقونة زمردة الرسمية (مقصوصة 1:1)</h2>
              <p className="text-sm text-[#475D57]">
                تم قص الحواف البيضاء الخارجية مع الحفاظ التام على التصميم الأصلي بدون أي تعديل أو نصوص.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#5B726B] dir-ltr">
            android:label="زمردة" · appName: "زمردة"
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {MIPMAP_SPECS.map((spec) => (
            <div
              key={spec.name}
              className="rounded-2xl border border-[#E2ECE8] bg-[#F7FAF9] p-4 flex flex-col items-center text-center gap-2"
            >
              <AppLogo size={Math.min(64, Math.max(36, Math.round(spec.px / 3)))} />
              <div className="text-[11px] font-mono font-semibold text-[#0F2922] dir-ltr break-all">
                {spec.name}
              </div>
              <div className="text-[11px] text-[#5B726B] tabular-nums">
                {spec.px}×{spec.px} px · {spec.note}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive package file viewer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <aside className="lg:col-span-4 bg-white rounded-3xl p-4 border border-[#E2ECE8] space-y-2">
          <div className="flex items-center gap-2 px-2 py-1.5 text-sm font-bold text-[#0F2922]">
            <FolderTree className="w-4 h-4 text-emerald-700" />
            <span>ملفات الحزمة الجاهزة</span>
          </div>
          <div className="space-y-1 max-h-[440px] overflow-y-auto">
            {PACKAGE_FILES.map((file) => {
              const active = file.path === selectedPath;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-right px-3 py-2.5 rounded-xl text-xs font-mono dir-ltr flex items-center gap-2 transition-colors ${
                    active
                      ? 'bg-emerald-50 text-emerald-900 font-semibold border border-emerald-200'
                      : 'text-[#475D57] hover:bg-[#F7FAF9] border border-transparent'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{file.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="lg:col-span-8 bg-[#0F241E] text-[#E6F2EE] rounded-3xl border border-[#1E3B33] overflow-hidden flex flex-col">
          <div className="px-5 py-3 bg-[#153129] border-b border-[#21453B] flex items-center justify-between gap-2 text-xs font-mono dir-ltr">
            <span className="truncate">{selectedPath}</span>
          </div>
          <pre className="p-5 text-xs leading-relaxed font-mono dir-ltr text-left overflow-auto max-h-[440px] flex-1">
            <code>{loadingFile ? 'Loading...' : fileContent}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
