import { FormEvent, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  Gamepad2,
  KeyRound,
  Lock,
  Play,
  PlusCircle,
  Power,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { computeHintDelaySeconds, tokenizeArabicText } from '../lib/arabicEvaluator';
import {
  DEFAULT_APPS,
  formatDurationArabic,
  formatIntervalArabic,
  formatRemainingArabic,
  hashPin,
  verifyPin,
} from '../lib/storage';
import type {
  AppSettings,
  LocalLicense,
  ManagedAppItem,
  QuestionItem,
  SettingsTab,
} from '../lib/types';

interface SettingsViewProps {
  settings: AppSettings;
  questions: QuestionItem[];
  license: LocalLicense | null;
  unlocked: boolean;
  initialTab?: SettingsTab;
  onUnlock: () => void;
  onLock: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onAddQuestion: (prompt: string, answer: string) => void;
  onDeleteQuestion: (id: string) => void;
  onTestQuestion: (question: QuestionItem) => void;
  onOpenAdmin: () => void;
  onResetLicense: () => void;
}

const INTERVAL_PRESETS_MIN = [1, 3, 5, 10, 15, 30];

export function SettingsView({
  settings,
  questions,
  license,
  unlocked,
  initialTab = 'general',
  onUnlock,
  onLock,
  onUpdateSettings,
  onAddQuestion,
  onDeleteQuestion,
  onTestQuestion,
  onOpenAdmin,
  onResetLicense,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // PIN gate state
  const [pinEntry, setPinEntry] = useState('');
  const [setupPin, setSetupPin] = useState('');
  const [setupPinConfirm, setSetupPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Add question form state
  const [questionText, setQuestionText] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // App selector state
  const [appQuery, setAppQuery] = useState('');
  const [customAppName, setCustomAppName] = useState('');
  const [customAppPkg, setCustomAppPkg] = useState('');

  // Change PIN state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newPinConfirm, setNewPinConfirm] = useState('');
  const [pinChangeMsg, setPinChangeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hasPin = Boolean(settings.pinHash && settings.pinSalt);

  const allApps = useMemo<ManagedAppItem[]>(() => {
    const merged = [...DEFAULT_APPS, ...settings.customApps];
    return merged.map((app) => ({
      ...app,
      selected: settings.selectedPackages.includes(app.packageName),
    }));
  }, [settings.customApps, settings.selectedPackages]);

  const filteredApps = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    if (!q) return allApps;
    return allApps.filter(
      (a) => a.name.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q)
    );
  }, [allApps, appQuery]);

  async function handleFirstPinSetup(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(setupPin)) {
      setPinError('الرمز السري يجب أن يتكون من 4 إلى 6 أرقام.');
      return;
    }
    if (setupPin !== setupPinConfirm) {
      setPinError('الرمزان غير متطابقين.');
      return;
    }
    const { hash, salt } = await hashPin(setupPin);
    onUpdateSettings({ ...settings, pinHash: hash, pinSalt: salt });
    setSetupPin('');
    setSetupPinConfirm('');
    setPinError(null);
    onUnlock();
  }

  async function handleVerifyPin(e: FormEvent) {
    e.preventDefault();
    if (!settings.pinHash || !settings.pinSalt) return;
    const ok = await verifyPin(pinEntry, settings.pinHash, settings.pinSalt);
    if (!ok) {
      setPinError('الرمز السري غير صحيح. حاول مرة أخرى.');
      setPinEntry('');
      return;
    }
    setPinEntry('');
    setPinError(null);
    onUnlock();
  }

  function appendDigit(digit: string) {
    if (pinEntry.length >= 6) return;
    setPinEntry((prev) => prev + digit);
    setPinError(null);
  }

  function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    const p = questionText.trim();
    const a = answerText.trim();
    if (!p || !a) return;
    onAddQuestion(p, a);
    setQuestionText('');
    setAnswerText('');
    setSavedBanner('تم حفظ السؤال والجواب محلياً بنجاح.');
    window.setTimeout(() => setSavedBanner(null), 3500);
  }

  function toggleAppPackage(pkg: string) {
    const exists = settings.selectedPackages.includes(pkg);
    const next = exists
      ? settings.selectedPackages.filter((p) => p !== pkg)
      : [...settings.selectedPackages, pkg];
    onUpdateSettings({ ...settings, selectedPackages: next });
  }

  function handleAddCustomApp(e: FormEvent) {
    e.preventDefault();
    const name = customAppName.trim();
    const pkg = customAppPkg.trim().toLowerCase();
    if (!name || !pkg || !pkg.includes('.')) return;
    const newApp: ManagedAppItem = {
      packageName: pkg,
      name,
      category: 'other',
      selected: true,
    };
    const nextCustom = [...settings.customApps.filter((a) => a.packageName !== pkg), newApp];
    const nextSelected = Array.from(new Set([...settings.selectedPackages, pkg]));
    onUpdateSettings({
      ...settings,
      customApps: nextCustom,
      selectedPackages: nextSelected,
    });
    setCustomAppName('');
    setCustomAppPkg('');
  }

  async function handleChangePin(e: FormEvent) {
    e.preventDefault();
    if (!settings.pinHash || !settings.pinSalt) return;
    const ok = await verifyPin(currentPin, settings.pinHash, settings.pinSalt);
    if (!ok) {
      setPinChangeMsg({ type: 'err', text: 'الرمز السري الحالي غير صحيح.' });
      return;
    }
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinChangeMsg({ type: 'err', text: 'الرمز الجديد يجب أن يكون من 4 إلى 6 أرقام.' });
      return;
    }
    if (newPin !== newPinConfirm) {
      setPinChangeMsg({ type: 'err', text: 'تأكيد الرمز الجديد غير متطابق.' });
      return;
    }
    const { hash, salt } = await hashPin(newPin);
    onUpdateSettings({ ...settings, pinHash: hash, pinSalt: salt });
    setCurrentPin('');
    setNewPin('');
    setNewPinConfirm('');
    setPinChangeMsg({ type: 'ok', text: 'تم تحديث الرمز السري بنجاح.' });
  }

  // LOCKED GATE
  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white rounded-3xl p-7 sm:p-8 border border-[#E2ECE8] shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#0F2922]">
              {hasPin ? 'الإعدادات مقفلة برمز سري' : 'تعيين الرمز السري للإعدادات'}
            </h1>
            <p className="text-sm text-[#475D57]">
              {hasPin
                ? 'أدخل الرمز السري لفتح إعدادات زمردة وإدارة الأسئلة والتطبيقات.'
                : 'أنشئ رمزاً سرياً (4–6 أرقام) لحماية إعدادات زمردة من التغيير.'}
            </p>
          </div>

          {!hasPin ? (
            <form onSubmit={handleFirstPinSetup} className="space-y-4">
              <div>
                <label htmlFor="setup-pin" className="block text-sm font-medium text-[#0F2922] mb-1.5">
                  الرمز السري الجديد (4–6 أرقام)
                </label>
                <input
                  id="setup-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={setupPin}
                  onChange={(e) => setSetupPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] text-center font-mono text-xl tracking-[0.5em] dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label
                  htmlFor="setup-pin-confirm"
                  className="block text-sm font-medium text-[#0F2922] mb-1.5"
                >
                  تأكيد الرمز السري
                </label>
                <input
                  id="setup-pin-confirm"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={setupPinConfirm}
                  onChange={(e) => setSetupPinConfirm(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] text-center font-mono text-xl tracking-[0.5em] dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              {pinError && (
                <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
                  {pinError}
                </div>
              )}
              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold transition-colors"
              >
                حفظ الرمز وفتح الإعدادات
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyPin} className="space-y-4">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinEntry}
                onChange={(e) => {
                  setPinEntry(e.target.value.replace(/\D/g, ''));
                  setPinError(null);
                }}
                placeholder="••••"
                aria-label="الرمز السري للإعدادات"
                className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-center font-mono text-2xl tracking-[0.5em] dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />

              <div className="grid grid-cols-3 gap-2 dir-ltr">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="h-12 rounded-xl border border-[#E2ECE8] bg-[#F7FAF9] hover:bg-emerald-50 text-lg font-semibold text-[#0F2922] tabular-nums transition-colors"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPinEntry('')}
                  className="h-12 rounded-xl border border-[#E2ECE8] bg-[#F7FAF9] hover:bg-slate-100 text-xs font-medium text-[#475D57]"
                >
                  مسح
                </button>
                <button
                  type="button"
                  onClick={() => appendDigit('0')}
                  className="h-12 rounded-xl border border-[#E2ECE8] bg-[#F7FAF9] hover:bg-emerald-50 text-lg font-semibold text-[#0F2922] tabular-nums transition-colors"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setPinEntry((prev) => prev.slice(0, -1))}
                  className="h-12 rounded-xl border border-[#E2ECE8] bg-[#F7FAF9] hover:bg-slate-100 text-xs font-medium text-[#475D57]"
                >
                  حذف
                </button>
              </div>

              {pinError && (
                <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-center">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold transition-colors"
              >
                فتح الإعدادات
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Settings }> = [
    { id: 'general', label: 'التشغيل والفاصل', icon: Settings },
    { id: 'apps', label: 'الألعاب والتطبيقات', icon: Gamepad2 },
    { id: 'add-question', label: 'إضافة سؤال', icon: PlusCircle },
    { id: 'preview-answers', label: 'معاينة الإجابة', icon: Eye },
    { id: 'security', label: 'الرمز والترخيص', icon: KeyRound },
  ];

  const previewWordCount = tokenizeArabicText(answerText).length;
  const previewHintSec = computeHintDelaySeconds(previewWordCount || 1);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2922]">إعدادات زمردة</h1>
          <p className="text-sm text-[#475D57] mt-1">
            تحكم كامل بالتشغيل المستمر، الألعاب المختارة، بنك الأسئلة، وسجل الإجابات.
          </p>
        </div>
        <button
          type="button"
          onClick={onLock}
          className="h-10 px-4 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F2F8F5] text-sm font-medium text-[#0F2922] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Lock className="w-4 h-4 text-emerald-700" />
          قفل الإعدادات
        </button>
      </div>

      {/* Interactive settings segmented bar */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#EAF1EE] rounded-2xl">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-[#0F2922] shadow-sm'
                  : 'text-[#475D57] hover:text-[#0F2922]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: General & Foreground Service Toggle */}
      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <section className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#0F2922] flex items-center gap-2">
                  <Power className="w-5 h-5 text-emerald-700" />
                  التشغيل
                </h2>
                <p className="text-sm text-[#475D57] leading-relaxed">
                  عند التفعيل يعمل تطبيق زمردة في الخلفية (Foreground Service) ويستمر فوق الألعاب
                  المختارة حتى بعد إغلاق كل النوافذ من الشاشة الرئيسية.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.serviceEnabled}
                aria-label="تفعيل التشغيل المستمر"
                onClick={() =>
                  onUpdateSettings({ ...settings, serviceEnabled: !settings.serviceEnabled })
                }
                className={`relative inline-flex h-8 w-14 shrink-0 rounded-full transition-colors p-1 ${
                  settings.serviceEnabled ? 'bg-emerald-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 rounded-full bg-white shadow transform transition-transform ${
                    settings.serviceEnabled ? '-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="pt-4 border-t border-[#E2ECE8] text-sm text-[#354E47] space-y-2">
              <div>
                الحالة الحالية:{' '}
                <strong className={settings.serviceEnabled ? 'text-emerald-800' : 'text-[#5B726B]'}>
                  {settings.serviceEnabled ? 'مفعّل — يعمل في الخلفية بدون إنترنت' : 'متوقف مؤقتاً'}
                </strong>
              </div>
              <div className="text-xs text-[#5B726B]">
                في نسخة أندرويد الفعلية، يتم تفعيل صلاحيتي الظهور فوق التطبيقات (SYSTEM_ALERT_WINDOW)
                وإحصاء الاستخدام (PACKAGE_USAGE_STATS) لمرة واحدة.
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#0F2922]">الفترة الزمنية بين كل سؤال</h2>
              <p className="text-sm text-[#475D57]">
                المضبوط حالياً:{' '}
                <strong className="text-emerald-800 tabular-nums">
                  {formatIntervalArabic(settings.intervalValue, settings.intervalUnit)}
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-2 p-1 bg-[#F2F8F5] rounded-xl w-fit">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    intervalUnit: 'minutes',
                    intervalValue: Math.max(1, Math.min(60, settings.intervalMinutes || 5)),
                  })
                }
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  settings.intervalUnit === 'minutes'
                    ? 'bg-white text-[#0F2922] shadow-sm'
                    : 'text-[#475D57]'
                }`}
              >
                بالدقائق
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    intervalUnit: 'seconds',
                    intervalValue: 20,
                  })
                }
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  settings.intervalUnit === 'seconds'
                    ? 'bg-white text-[#0F2922] shadow-sm'
                    : 'text-[#475D57]'
                }`}
              >
                بالثواني (للتجربة)
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs text-[#5B726B] tabular-nums">
                <span>{settings.intervalUnit === 'minutes' ? '1 دقيقة' : '10 ثوانٍ'}</span>
                <span className="font-semibold text-[#0F2922]">
                  {settings.intervalValue} {settings.intervalUnit === 'minutes' ? 'دقيقة' : 'ثانية'}
                </span>
                <span>{settings.intervalUnit === 'minutes' ? '60 دقيقة' : '120 ثانية'}</span>
              </div>
              <input
                type="range"
                min={settings.intervalUnit === 'minutes' ? 1 : 10}
                max={settings.intervalUnit === 'minutes' ? 60 : 120}
                step={settings.intervalUnit === 'minutes' ? 1 : 5}
                value={settings.intervalValue}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateSettings({
                    ...settings,
                    intervalValue: val,
                    intervalMinutes: settings.intervalUnit === 'minutes' ? val : settings.intervalMinutes,
                  });
                }}
                className="w-full accent-emerald-700"
              />
            </div>

            {settings.intervalUnit === 'minutes' && (
              <div className="flex flex-wrap gap-2">
                {INTERVAL_PRESETS_MIN.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        intervalUnit: 'minutes',
                        intervalValue: m,
                        intervalMinutes: m,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors tabular-nums ${
                      settings.intervalValue === m
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-[#F7FAF9] border-[#D4E2DC] text-[#0F2922] hover:bg-emerald-50'
                    }`}
                  >
                    {m} د
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Installed Games & Apps Selector */}
      {activeTab === 'apps' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#0F2922]">الألعاب والتطبيقات المختارة</h2>
              <p className="text-sm text-[#475D57] tabular-nums">
                تم اختيار {settings.selectedPackages.length} تطبيقات ليظهر فوقها سؤال زمردة.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#5B726B] absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={appQuery}
                onChange={(e) => setAppQuery(e.target.value)}
                placeholder="ابحث عن لعبة أو تطبيق..."
                className="w-full h-10 pr-9 pl-3 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredApps.map((app) => (
              <label
                key={app.packageName}
                className={`flex items-center justify-between gap-3 p-4 rounded-2xl border cursor-pointer transition-colors ${
                  app.selected
                    ? 'bg-emerald-50/70 border-emerald-300'
                    : 'bg-[#F9FCFB] border-[#E2ECE8] hover:border-[#CBD8D3]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[#0F2922] truncate">{app.name}</div>
                  <div className="text-[11px] font-mono text-[#5B726B] truncate dir-ltr text-right">
                    {app.packageName}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={app.selected}
                  onChange={() => toggleAppPackage(app.packageName)}
                  className="w-5 h-5 accent-emerald-700 shrink-0"
                />
              </label>
            ))}
          </div>

          <form
            onSubmit={handleAddCustomApp}
            className="pt-5 border-t border-[#E2ECE8] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label htmlFor="custom-app-name" className="block text-xs font-medium text-[#475D57] mb-1">
                اسم التطبيق المخصص
              </label>
              <input
                id="custom-app-name"
                type="text"
                value={customAppName}
                onChange={(e) => setCustomAppName(e.target.value)}
                placeholder="مثال: لعبة الذكاء"
                className="w-full h-10 px-3 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="custom-app-pkg" className="block text-xs font-medium text-[#475D57] mb-1">
                اسم الحزمة (Package Name)
              </label>
              <input
                id="custom-app-pkg"
                type="text"
                value={customAppPkg}
                onChange={(e) => setCustomAppPkg(e.target.value)}
                placeholder="com.example.game"
                className="w-full h-10 px-3 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm font-mono dir-ltr text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                className="w-full h-10 rounded-xl bg-[#0F2922] hover:bg-emerald-900 text-white text-sm font-medium transition-colors"
              >
                إضافة تطبيق
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: Add Question (Exact User Spec) */}
      {activeTab === 'add-question' && (
        <div className="max-w-2xl mx-auto bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="w-5 h-5 text-emerald-700" />
            <h2 className="text-xl font-bold text-[#0F2922]">إضافة سؤال</h2>
          </div>

          <form onSubmit={handleSaveQuestion} className="space-y-5">
            <div>
              <label htmlFor="new-question" className="block text-sm font-semibold text-[#0F2922] mb-2">
                السؤال
              </label>
              <textarea
                id="new-question"
                rows={4}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="اكتب السؤال الدراسي هنا..."
                className="w-full p-4 rounded-2xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] text-base focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-y"
              />
            </div>

            <div>
              <label htmlFor="new-answer" className="block text-sm font-semibold text-[#0F2922] mb-2">
                الجواب
              </label>
              <textarea
                id="new-answer"
                rows={3}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder="اكتب الإجابة النموذجية هنا..."
                className="w-full p-4 rounded-2xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] text-base focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-y"
              />
              {previewWordCount > 0 && (
                <p className="text-xs text-[#5B726B] mt-2 tabular-nums">
                  عدد الكلمات: {previewWordCount} · وقت ظهور التلميح عند خطأ كلمة واحدة:{' '}
                  <strong className="text-emerald-800">{previewHintSec} ثانية</strong>
                </p>
              )}
            </div>

            {savedBanner && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>{savedBanner}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={!questionText.trim() || !answerText.trim()}
                className="h-12 px-8 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold text-base transition-colors"
              >
                حفظ
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('preview-answers')}
                className="h-12 px-5 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F7FAF9] text-sm font-medium text-[#0F2922]"
              >
                معاينة الإجابات ({questions.length})
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: Preview Answers + Duration + Error Count */}
      {activeTab === 'preview-answers' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <ClipboardList className="w-5 h-5 text-emerald-700" />
              <div>
                <h2 className="text-xl font-bold text-[#0F2922]">معاينة الإجابة وسجل الحلول</h2>
                <p className="text-sm text-[#475D57]">
                  جميع الأسئلة وحلولها مع المدة الزمنية المستغرقة وعدد الأخطاء أثناء الحل.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('add-question')}
              className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium inline-flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              إضافة سؤال
            </button>
          </div>

          {questions.length === 0 ? (
            <div className="text-center py-12 text-sm text-[#5B726B]">
              لا توجد أسئلة مضافة بعد. اضغط على «إضافة سؤال» للبدء.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right border-collapse">
                <thead>
                  <tr className="border-b border-[#E2ECE8] text-xs text-[#5B726B]">
                    <th className="py-3 px-3 font-semibold">السؤال</th>
                    <th className="py-3 px-3 font-semibold">الحل النموذجي</th>
                    <th className="py-3 px-3 font-semibold">آخر مدة</th>
                    <th className="py-3 px-3 font-semibold">متوسط المدة</th>
                    <th className="py-3 px-3 font-semibold">عدد الأخطاء</th>
                    <th className="py-3 px-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3F1]">
                  {questions.map((q) => {
                    const avgSec =
                      q.solvedCount > 0 ? Math.round(q.totalDurationSec / q.solvedCount) : null;
                    return (
                      <tr key={q.id} className="hover:bg-[#F9FCFB] align-top">
                        <td className="py-4 px-3 font-medium text-[#0F2922] max-w-xs">{q.prompt}</td>
                        <td className="py-4 px-3 font-semibold text-emerald-800 max-w-xs">{q.answer}</td>
                        <td className="py-4 px-3 tabular-nums text-[#354E47] whitespace-nowrap">
                          {formatDurationArabic(q.lastDurationSec)}
                        </td>
                        <td className="py-4 px-3 tabular-nums text-[#354E47] whitespace-nowrap">
                          {formatDurationArabic(avgSec)}
                        </td>
                        <td className="py-4 px-3 tabular-nums whitespace-nowrap">
                          <span className="font-bold text-[#0F2922]">{q.totalErrors}</span>
                          <span className="text-xs text-[#5B726B] mr-1">
                            ({q.solvedCount} حلول)
                          </span>
                        </td>
                        <td className="py-4 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onTestQuestion(q)}
                              className="h-8 px-2.5 rounded-lg border border-[#CBD8D3] bg-white hover:bg-emerald-50 text-xs font-medium text-[#0F2922] inline-flex items-center gap-1"
                            >
                              <Play className="w-3 h-3 text-emerald-700" />
                              تجربة
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteQuestion(q.id)}
                              aria-label="حذف السؤال"
                              className="h-8 w-8 rounded-lg border border-[#E2ECE8] hover:bg-red-50 hover:border-red-200 text-[#5B726B] hover:text-red-700 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PIN change & License */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <section className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-5">
            <h2 className="text-lg font-bold text-[#0F2922]">تغيير الرمز السري للإعدادات</h2>
            <form onSubmit={handleChangePin} className="space-y-4">
              <div>
                <label htmlFor="curr-pin" className="block text-sm font-medium text-[#0F2922] mb-1">
                  الرمز السري الحالي
                </label>
                <input
                  id="curr-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] font-mono text-center tracking-widest dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label htmlFor="chg-new-pin" className="block text-sm font-medium text-[#0F2922] mb-1">
                  الرمز الجديد (4–6 أرقام)
                </label>
                <input
                  id="chg-new-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] font-mono text-center tracking-widest dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label htmlFor="chg-confirm-pin" className="block text-sm font-medium text-[#0F2922] mb-1">
                  تأكيد الرمز الجديد
                </label>
                <input
                  id="chg-confirm-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPinConfirm}
                  onChange={(e) => setNewPinConfirm(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] font-mono text-center tracking-widest dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              {pinChangeMsg && (
                <div
                  className={`rounded-xl px-4 py-2.5 text-sm border ${
                    pinChangeMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {pinChangeMsg.text}
                </div>
              )}
              <button
                type="submit"
                className="h-11 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm"
              >
                تحديث الرمز السري
              </button>
            </form>
          </section>

          <section className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-[#0F2922]">حالة الترخيص المحلي (Offline)</h2>
              {license ? (
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-2 pb-2 border-b border-[#EEF3F1]">
                    <dt className="text-[#5B726B]">الكود</dt>
                    <dd className="font-mono font-semibold text-[#0F2922] dir-ltr">{license.code}</dd>
                  </div>
                  <div className="flex justify-between gap-2 pb-2 border-b border-[#EEF3F1]">
                    <dt className="text-[#5B726B]">المدة</dt>
                    <dd className="font-medium text-[#0F2922]">{license.durationLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2 pb-2 border-b border-[#EEF3F1]">
                    <dt className="text-[#5B726B]">المتبقي</dt>
                    <dd className="font-semibold text-emerald-800">
                      {formatRemainingArabic(license.expiresAt)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#5B726B]">معرّف الجهاز</dt>
                    <dd className="font-mono text-xs text-[#475D57] dir-ltr">{license.deviceId}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-[#5B726B]">لا يوجد ترخيص مفعّل حالياً.</p>
              )}
            </div>

            <div className="flex flex-wrap gap-3 pt-4 border-t border-[#E2ECE8]">
              <button
                type="button"
                onClick={onOpenAdmin}
                className="h-10 px-4 rounded-xl bg-[#0F2922] hover:bg-emerald-900 text-white text-sm font-medium"
              >
                فتح لوحة المدير للأكواد
              </button>
              <button
                type="button"
                onClick={onResetLicense}
                className="h-10 px-4 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-sm font-medium"
              >
                إلغاء التفعيل المحلي
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
