/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  Download,
  Eye,
  FlaskConical,
  Gamepad2,
  Home,
  Lock,
  Play,
  PlusCircle,
  Settings,
} from 'lucide-react';
import { ActivationScreen } from './components/ActivationScreen';
import { AdminPanelView } from './components/AdminPanelView';
import { AppLogo } from './components/AppLogo';
import { ExportPackageView } from './components/ExportPackageView';
import { GameSimulatorView } from './components/GameSimulatorView';
import { OverlayQuestionModal } from './components/OverlayQuestionModal';
import { SettingsView } from './components/SettingsView';
import { SpellingLabView } from './components/SpellingLabView';
import { testConnection } from './lib/firebase';
import {
  clearLocalLicense,
  DEFAULT_APPS,
  formatDurationArabic,
  formatIntervalArabic,
  formatRemainingArabic,
  getOrCreateDeviceId,
  isLicenseActive,
  loadAttempts,
  loadLocalLicense,
  loadQuestions,
  loadSettings,
  saveAttempts,
  saveLocalLicense,
  saveQuestions,
  saveSettings,
} from './lib/storage';
import type {
  AppSettings,
  AppView,
  AttemptRecord,
  LocalLicense,
  QuestionItem,
  SettingsTab,
} from './lib/types';

declare global {
  interface Window {
    ZamurradaAndroid?: {
      setServiceEnabled: (enabled: boolean) => void;
      syncConfig: (intervalMs: number, selectedPackagesJson: string, questionsJson: string) => void;
      requestOverlayPermission: () => void;
      requestUsageStatsPermission: () => void;
      getInstalledAppsJson: () => string;
    };
  }
}

export default function App() {
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [license, setLicense] = useState<LocalLicense | null>(() => loadLocalLicense());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [questions, setQuestions] = useState<QuestionItem[]>(() => loadQuestions());
  const [attempts, setAttempts] = useState<AttemptRecord[]>(() => loadAttempts());

  const [view, setView] = useState<AppView>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [settingsUnlocked, setSettingsUnlocked] = useState(false);

  // Active overlay state
  const [overlayQuestion, setOverlayQuestion] = useState<QuestionItem | null>(null);
  const [overlayAppName, setOverlayAppName] = useState('Roblox');
  const [nextQuestionIdx, setNextQuestionIdx] = useState(0);

  useEffect(() => {
    void testConnection();
  }, []);

  // Keep native Android Foreground Service synced when running inside the APK
  useEffect(() => {
    const bridge = window.ZamurradaAndroid;
    if (!bridge) return;
    try {
      const intervalMs =
        settings.intervalUnit === 'seconds'
          ? settings.intervalValue * 1000
          : settings.intervalValue * 60 * 1000;
      bridge.syncConfig(
        intervalMs,
        JSON.stringify(settings.selectedPackages),
        JSON.stringify(questions.map((q) => ({ prompt: q.prompt, answer: q.answer })))
      );
      bridge.setServiceEnabled(settings.serviceEnabled);
    } catch {
      // Ignore bridge errors in web preview
    }
  }, [settings, questions]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleAddQuestion = useCallback((prompt: string, answer: string) => {
    const item: QuestionItem = {
      id: `q-${Date.now()}`,
      prompt,
      answer,
      createdAt: new Date().toISOString(),
      totalAttempts: 0,
      totalErrors: 0,
      lastDurationSec: null,
      totalDurationSec: 0,
      lastAttemptErrors: 0,
      solvedCount: 0,
    };
    setQuestions((prev) => {
      const next = [item, ...prev];
      saveQuestions(next);
      return next;
    });
  }, []);

  const handleDeleteQuestion = useCallback((id: string) => {
    setQuestions((prev) => {
      const next = prev.filter((q) => q.id !== id);
      saveQuestions(next);
      return next;
    });
  }, []);

  const handleTriggerOverlay = useCallback(
    (appName?: string, explicitQuestion?: QuestionItem) => {
      if (questions.length === 0) return;
      const target = explicitQuestion ?? questions[nextQuestionIdx % questions.length];
      setOverlayAppName(appName ?? selectedAppLabel(settings));
      setOverlayQuestion(target);
      if (!explicitQuestion) {
        setNextQuestionIdx((prev) => prev + 1);
      }
    },
    [questions, nextQuestionIdx, settings]
  );

  const handleSolvedOverlay = useCallback(
    (result: {
      questionId: string;
      durationSec: number;
      errorCount: number;
      usedHint: boolean;
    }) => {
      const q = questions.find((item) => item.id === result.questionId);
      setQuestions((prev) => {
        const next = prev.map((item) => {
          if (item.id !== result.questionId) return item;
          return {
            ...item,
            totalAttempts: item.totalAttempts + 1,
            solvedCount: item.solvedCount + 1,
            totalErrors: item.totalErrors + result.errorCount,
            lastAttemptErrors: result.errorCount,
            lastDurationSec: result.durationSec,
            totalDurationSec: item.totalDurationSec + result.durationSec,
          };
        });
        saveQuestions(next);
        return next;
      });

      if (q) {
        const rec: AttemptRecord = {
          id: `att-${Date.now()}`,
          questionId: q.id,
          questionPrompt: q.prompt,
          correctAnswer: q.answer,
          durationSec: result.durationSec,
          errorCount: result.errorCount,
          usedHint: result.usedHint,
          solvedAt: new Date().toISOString(),
        };
        setAttempts((prev) => {
          const next = [rec, ...prev];
          saveAttempts(next);
          return next;
        });
      }
      setOverlayQuestion(null);
    },
    [questions]
  );

  const handleActivated = useCallback((lic: LocalLicense) => {
    saveLocalLicense(lic);
    setLicense(lic);
    setView('home');
  }, []);

  const handleResetLicense = useCallback(() => {
    clearLocalLicense();
    setLicense(null);
    setSettingsUnlocked(false);
    setView('home');
  }, []);

  const stats = useMemo(() => {
    const totalSolved = attempts.length;
    const totalErrors = attempts.reduce((acc, a) => acc + a.errorCount, 0);
    const totalDuration = attempts.reduce((acc, a) => acc + a.durationSec, 0);
    const avgDuration = totalSolved > 0 ? Math.round(totalDuration / totalSolved) : null;
    return { totalSolved, totalErrors, avgDuration };
  }, [attempts]);

  const openSettingsSection = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    setView('settings');
  }, []);

  const licenseValid = isLicenseActive(license);

  // Admin panel can be reached even before first activation so owner can generate codes right away
  if (!licenseValid && view === 'admin') {
    return (
      <div className="min-h-screen bg-[#F7FAF9]">
        <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8 border-b border-[#E2ECE8]">
          <div className="flex items-center gap-3 shrink-0">
            <AppLogo size={34} className="rounded-lg" />
            <span className="font-display text-lg font-bold text-[#0F2922] whitespace-nowrap">
              زمردة
            </span>
          </div>
          <button
            type="button"
            onClick={() => setView('home')}
            className="text-sm font-medium text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
          >
            العودة لشاشة التفعيل
          </button>
        </header>
        <main className="w-full max-w-6xl mx-auto px-6 py-8">
          <AdminPanelView onBack={() => setView('home')} />
        </main>
      </div>
    );
  }

  // First-run activation gate
  if (!licenseValid) {
    return (
      <ActivationScreen
        deviceId={deviceId}
        onActivated={handleActivated}
        onOpenAdmin={() => setView('admin')}
      />
    );
  }

  const navItems: Array<{ id: AppView; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'play-sim', label: 'تجربة القفل', icon: Gamepad2 },
    { id: 'lab', label: 'مختبر التصحيح', icon: FlaskConical },
    { id: 'export', label: 'الحزمة والتصدير', icon: Download },
  ];

  return (
    <div className="min-h-screen bg-[#F7FAF9] flex flex-col pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2ECE8]">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand mark */}
          <button
            type="button"
            onClick={() => setView('home')}
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
          >
            <AppLogo size={34} className="rounded-lg" />
            <span className="font-display text-xl font-bold text-[#0F2922] whitespace-nowrap shrink-0">
              زمردة
            </span>
          </button>

          {/* Zone 2: 4 single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475D57]">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-[#0F2922] border-emerald-700 font-semibold'
                      : 'border-transparent hover:text-[#0F2922]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => {
              setSettingsTab('general');
              setView('settings');
            }}
            className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            {settingsUnlocked ? <Settings className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>الإعدادات</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {view === 'home' && (
          <div className="space-y-10">
            {/* Hero 2-column balanced split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 bg-white rounded-3xl p-7 sm:p-9 border border-[#E2ECE8] flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-[#5B726B]">
                    <span>{settings.serviceEnabled ? 'التشغيل مفعّل في الخلفية' : 'التشغيل متوقف'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Offline بالكامل</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRemainingArabic(license?.expiresAt ?? null)}</span>
                  </div>

                  <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0F2922] leading-tight">
                    زمردة — مراجعة ذكية فوق الألعاب المختارة
                  </h1>

                  <p className="text-base text-[#354E47] leading-relaxed max-w-xl">
                    تظهر نافذة السؤال فوق الألعاب والتطبيقات المحددة ولا تُغلق إلا بعد كتابة الإجابة
                    الصحيحة، مع تلوين إملائي موضعي وتلميحات تلقائية ذكية.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={questions.length === 0}
                    onClick={() => handleTriggerOverlay()}
                    className="h-12 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    جرّب سؤال القفل الآن
                  </button>
                  <button
                    type="button"
                    onClick={() => openSettingsSection('add-question')}
                    className="h-12 px-5 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F2F8F5] text-[#0F2922] font-medium text-sm inline-flex items-center gap-2 transition-colors"
                  >
                    <PlusCircle className="w-4 h-4 text-emerald-700" />
                    إضافة سؤال
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#0F2922] text-white rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6">
                <div className="flex items-center gap-4">
                  <AppLogo size={64} className="rounded-2xl" />
                  <div>
                    <h2 className="text-xl font-bold text-white">حالة الحماية اليومية</h2>
                    <p className="text-sm text-emerald-100/80 mt-0.5">
                      {formatIntervalArabic(settings.intervalValue, settings.intervalUnit)}
                    </p>
                  </div>
                </div>

                <dl className="space-y-3 text-sm border-t border-white/15 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-emerald-100/75">التطبيقات المختارة</dt>
                    <dd className="font-semibold tabular-nums">
                      {settings.selectedPackages.length} تطبيقات
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-emerald-100/75">خدمة الخلفية</dt>
                    <dd className="font-semibold">
                      {settings.serviceEnabled ? 'تعمل باستمرار' : 'متوقفة'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-emerald-100/75">قفل الإعدادات</dt>
                    <dd className="font-semibold">
                      {settings.pinHash ? 'محمي برمز سري' : 'بانتظار تعيين رمز'}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => openSettingsSection('general')}
                  className="w-full h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
                >
                  تعديل إعدادات التشغيل والألعاب
                </button>
              </div>
            </section>

            {/* Full-width 4-column unboxed summary strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-5 border border-[#E2ECE8]">
                <div className="text-xs text-[#5B726B]">الأسئلة المسجلة</div>
                <div className="text-3xl font-bold text-[#0F2922] mt-1 tabular-nums">
                  {questions.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-5 border border-[#E2ECE8]">
                <div className="text-xs text-[#5B726B]">الإجابات المكتملة</div>
                <div className="text-3xl font-bold text-[#0F2922] mt-1 tabular-nums">
                  {stats.totalSolved}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-5 border border-[#E2ECE8]">
                <div className="text-xs text-[#5B726B]">إجمالي الأخطاء</div>
                <div className="text-3xl font-bold text-[#0F2922] mt-1 tabular-nums">
                  {stats.totalErrors}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-5 border border-[#E2ECE8]">
                <div className="text-xs text-[#5B726B]">متوسط زمن الإجابة</div>
                <div className="text-3xl font-bold text-[#0F2922] mt-1 tabular-nums">
                  {formatDurationArabic(stats.avgDuration)}
                </div>
              </div>
            </section>

            {/* Clean interactive navigation rows */}
            <section className="bg-white rounded-3xl border border-[#E2ECE8] divide-y divide-[#EEF3F1]">
              {[
                {
                  title: 'معاينة الإجابة وسجل الأخطاء',
                  desc: 'عرض جميع الأسئلة وحلولها والمدة المستغرقة وعدد الأخطاء لكل سؤال.',
                  icon: Eye,
                  action: () => openSettingsSection('preview-answers'),
                },
                {
                  title: 'مختبر محرك التصحيح (اختبار كلمة الهلال)',
                  desc: 'التحقق من التلوين الموضعي، التطبيع (ة↔ت / أ↔ا)، وتلميحات (ال) الفورية.',
                  icon: FlaskConical,
                  action: () => setView('lab'),
                },
                {
                  title: 'تنزيل حزمة مشروع أندرويد الكاملة (ZIP)',
                  desc: 'جاهزة لبناء APK باسم زمردة مع الأيقونة المقصوصة 1:1 وكافة مقاسات mipmap.',
                  icon: Download,
                  action: () => setView('export'),
                },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.title}
                    type="button"
                    onClick={row.action}
                    className="w-full px-6 py-5 flex items-center justify-between gap-4 text-right hover:bg-[#F7FAF9] transition-colors first:rounded-t-3xl last:rounded-b-3xl"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0F2922] text-base">{row.title}</div>
                        <div className="text-sm text-[#5B726B] truncate">{row.desc}</div>
                      </div>
                    </div>
                    <ChevronLeft className="w-5 h-5 text-[#5B726B] shrink-0" />
                  </button>
                );
              })}
            </section>
          </div>
        )}

        {view === 'play-sim' && (
          <GameSimulatorView
            settings={settings}
            questions={questions}
            overlayOpen={Boolean(overlayQuestion)}
            onTriggerOverlay={handleTriggerOverlay}
          />
        )}

        {view === 'lab' && <SpellingLabView />}

        {view === 'export' && <ExportPackageView />}

        {view === 'settings' && (
          <SettingsView
            settings={settings}
            questions={questions}
            license={license}
            unlocked={settingsUnlocked}
            initialTab={settingsTab}
            onUnlock={() => setSettingsUnlocked(true)}
            onLock={() => setSettingsUnlocked(false)}
            onUpdateSettings={handleUpdateSettings}
            onAddQuestion={handleAddQuestion}
            onDeleteQuestion={handleDeleteQuestion}
            onTestQuestion={(q) => handleTriggerOverlay(selectedAppLabel(settings), q)}
            onOpenAdmin={() => setView('admin')}
            onResetLicense={handleResetLicense}
          />
        )}

        {view === 'admin' && <AdminPanelView onBack={() => setView('home')} />}
      </main>

      {/* Quiet footer */}
      <footer className="hidden md:block border-t border-[#E2ECE8] bg-white">
        <div className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between text-xs text-[#5B726B]">
          <span>زمردة · تطبيق تعليمي Offline-first</span>
          {import.meta.env.VITE_HIDE_ADMIN_UI !== 'true' && (
            <button
              type="button"
              onClick={() => setView('admin')}
              className="hover:text-[#0F2922] underline underline-offset-4"
            >
              لوحة المدير لإصدار الأكواد
            </button>
          )}
        </div>
      </footer>

      {/* Mobile bottom tab navigation (compact height <= 60px) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-white/95 backdrop-blur-md border-t border-[#E2ECE8] grid grid-cols-4 items-center">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-emerald-800' : 'text-[#5B726B]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[76px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Blocking Overlay Question Modal */}
      {overlayQuestion && (
        <OverlayQuestionModal
          question={overlayQuestion}
          appName={overlayAppName}
          pinHash={settings.pinHash}
          pinSalt={settings.pinSalt}
          onSolved={handleSolvedOverlay}
          onAdminEmergencyClose={() => setOverlayQuestion(null)}
        />
      )}
    </div>
  );
}

function selectedAppLabel(settings: AppSettings): string {
  const found = [...DEFAULT_APPS, ...settings.customApps].find((app) =>
    settings.selectedPackages.includes(app.packageName)
  );
  return found?.name ?? 'Roblox';
}
