import { useEffect, useState } from 'react';
import { Gamepad2, HelpCircle, Pause, Play } from 'lucide-react';
import { DEFAULT_APPS, formatIntervalArabic } from '../lib/storage';
import type { AppSettings, QuestionItem } from '../lib/types';
import { AppLogo } from './AppLogo';

interface GameSimulatorViewProps {
  settings: AppSettings;
  questions: QuestionItem[];
  overlayOpen: boolean;
  onTriggerOverlay: (appName: string, question?: QuestionItem) => void;
}

export function GameSimulatorView({
  settings,
  questions,
  overlayOpen,
  onTriggerOverlay,
}: GameSimulatorViewProps) {
  const activeApps = [...DEFAULT_APPS, ...settings.customApps].filter((app) =>
    settings.selectedPackages.includes(app.packageName)
  );
  const [selectedAppName, setSelectedAppName] = useState(
    activeApps[0]?.name ?? 'Roblox'
  );
  const [running, setRunning] = useState(false);
  const [countdown, setCountdown] = useState(10);

  useEffect(() => {
    if (!running || overlayOpen || !settings.serviceEnabled) return;
    if (countdown <= 0) {
      setRunning(false);
      setCountdown(10);
      onTriggerOverlay(selectedAppName);
      return;
    }
    const id = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [running, countdown, overlayOpen, settings.serviceEnabled, selectedAppName, onTriggerOverlay]);

  const intervalDisplay = formatIntervalArabic(settings.intervalValue, settings.intervalUnit);

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2922]">محاكي القفل فوق الألعاب</h1>
        <p className="text-sm sm:text-base text-[#475D57] max-w-2xl">
          جرّب كيف تظهر نافذة زمردة فوق الألعاب المختارة وتمنع استئناف اللعب إلا بعد كتابة الإجابة
          الصحيحة.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Controls */}
        <section className="lg:col-span-5 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
          <div className="space-y-2">
            <label htmlFor="sim-app" className="block text-sm font-semibold text-[#0F2922]">
              اختر اللعبة المفتوحة الآن
            </label>
            <select
              id="sim-app"
              value={selectedAppName}
              onChange={(e) => setSelectedAppName(e.target.value)}
              className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {(activeApps.length > 0 ? activeApps : DEFAULT_APPS.slice(0, 4)).map((app) => (
                <option key={app.packageName} value={app.name}>
                  {app.name}
                </option>
              ))}
            </select>
          </div>

          <div className="text-sm text-[#475D57] space-y-2 pt-3 border-t border-[#E2ECE8]">
            <div>
              حالة التشغيل في الإعدادات:{' '}
              <strong className={settings.serviceEnabled ? 'text-emerald-800' : 'text-red-700'}>
                {settings.serviceEnabled ? 'مفعّل' : 'متوقف — فعّله من الإعدادات'}
              </strong>
            </div>
            <div>الفترة الزمنية المضبوطة: {intervalDisplay}</div>
            <div className="tabular-nums">عدد الأسئلة الجاهزة: {questions.length}</div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              disabled={questions.length === 0}
              onClick={() => onTriggerOverlay(selectedAppName)}
              className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
            >
              <HelpCircle className="w-4 h-4" />
              إظهار سؤال القفل الآن
            </button>

            <button
              type="button"
              disabled={!settings.serviceEnabled || questions.length === 0}
              onClick={() => {
                if (running) {
                  setRunning(false);
                } else {
                  setCountdown(10);
                  setRunning(true);
                }
              }}
              className="w-full h-11 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F7FAF9] disabled:opacity-50 text-[#0F2922] font-medium text-sm flex items-center justify-center gap-2"
            >
              {running ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>إيقاف العدّاد ({countdown} ث)</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 text-emerald-700" />
                  <span>تشغيل عدّاد تجريبي (10 ثوانٍ)</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Simulated phone game viewport */}
        <section className="lg:col-span-7 bg-[#10263A] rounded-3xl p-6 sm:p-8 text-white border border-[#1E3F5C] flex flex-col justify-between min-h-[360px] relative overflow-hidden">
          <div className="flex items-center justify-between text-xs text-sky-100/80">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Gamepad2 className="w-4 h-4" />
              {selectedAppName}
            </span>
            <span className="tabular-nums">
              {running ? `سؤال زمردة بعد ${countdown} ث` : 'جلسة لعب نشطة'}
            </span>
          </div>

          <div className="my-8 flex flex-col items-center text-center gap-4">
            <AppLogo size={64} className="rounded-2xl shadow-lg" />
            <div className="space-y-1 max-w-sm">
              <h2 className="text-xl font-bold text-white">شاشة اللعبة — {selectedAppName}</h2>
              <p className="text-sm text-sky-100/80 leading-relaxed">
                في نظام أندرويد الحقيقي تبقى خدمة زمردة في الخلفية حتى بعد إغلاق جميع النوافذ، وتعرض
                سؤالاً لا يُغلق إلا بعد الإجابة الصحيحة.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sky-100/70 pt-4 border-t border-white/10">
            <span>التشغيل في الخلفية: Foreground Service</span>
            <span>وضع التشغيل: Offline بالكامل</span>
          </div>
        </section>
      </div>
    </div>
  );
}
