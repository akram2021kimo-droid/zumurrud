import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  LogOut,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  buildApiUrl,
  computeLocalCodeStatus,
  formatCodeDurationLabel,
  generateActivationCodeString,
  getApiBaseUrl,
  loadLocalAdminCredential,
  loadLocalCodes,
  saveLocalAdminCredential,
  saveLocalCodes,
  setApiBaseUrl,
  verifyLocalAdminCredential,
  type LocalStoredCode,
} from '../lib/storage';
import type { AdminCodeRecord } from '../lib/types';

interface AdminPanelViewProps {
  onBack: () => void;
}

const DURATION_OPTIONS: Array<{ label: string; hours: number | null }> = [
  { label: 'يوم واحد (24 ساعة)', hours: 24 },
  { label: '7 أيام (أسبوع)', hours: 24 * 7 },
  { label: '30 يوماً (شهر)', hours: 24 * 30 },
  { label: '90 يوماً (3 أشهر)', hours: 24 * 90 },
  { label: 'سنة كاملة (365 يوماً)', hours: 24 * 365 },
  { label: 'مدى الحياة', hours: null },
];

const STATUS_LABEL: Record<AdminCodeRecord['status'], string> = {
  available: 'متاح للتفعيل',
  active: 'مفعّل حالياً',
  expired: 'منتهي الصلاحية',
  revoked: 'ملغي',
};

function mapLocalCodeToRecord(item: LocalStoredCode): AdminCodeRecord {
  return {
    code: item.code,
    label: item.label,
    durationHours: item.durationHours,
    durationLabel: item.durationLabel,
    createdAt: item.createdAt,
    expiresAt: item.expiresAt,
    activatedAt: item.activatedAt,
    boundDeviceId: item.boundDeviceId,
    status: computeLocalCodeStatus(item),
  };
}

async function safeParseJson(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function AdminPanelView({ onBack }: AdminPanelViewProps) {
  const [token, setToken] = useState<string | null>(null);
  const [mode, setMode] = useState<'server' | 'offline'>('server');
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState(false);

  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());
  const [serverNotice, setServerNotice] = useState<string | null>(null);

  const [codes, setCodes] = useState<AdminCodeRecord[]>([]);
  const [label, setLabel] = useState('');
  const [durationChoice, setDurationChoice] = useState<string>('720');
  const [customHours, setCustomHours] = useState('48');
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const fetchStatus = useCallback(async (overrideBase?: string) => {
    setStatusLoading(true);
    setAuthError(null);
    setServerNotice(null);
    try {
      const res = await fetch(buildApiUrl('/api/admin/status', overrideBase));
      const data = await safeParseJson(res);
      if (res.ok && data && typeof data.configured === 'boolean') {
        setMode('server');
        setConfigured(data.configured);
      } else {
        throw new Error('server-unavailable');
      }
    } catch {
      // No Express backend available (e.g., inside offline Android APK WebView)
      setMode('offline');
      setConfigured(Boolean(loadLocalAdminCredential()));
      setServerNotice(
        'يعمل التطبيق حالياً بدون خادم متصل (وضع APK المحلي). يمكنك إعداد كلمة مرور محلية لإدارة الأكواد أو ربط رابط الخادم أدناه.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchCodes = useCallback(
    async (authToken: string, activeMode: 'server' | 'offline') => {
      setActionError(null);
      if (activeMode === 'offline') {
        setCodes(loadLocalCodes().map(mapLocalCodeToRecord));
        return;
      }
      try {
        const res = await fetch(buildApiUrl('/api/admin/codes'), {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.status === 401) {
          setToken(null);
          setAuthError('انتهت جلسة المدير، يرجى تسجيل الدخول مجدداً.');
          return;
        }
        const data = await safeParseJson(res);
        if (!res.ok || !data) {
          setActionError(
            (typeof data?.error === 'string' && data.error) || 'تعذر تحميل قائمة الأكواد من الخادم.'
          );
          return;
        }
        setCodes(Array.isArray(data.codes) ? (data.codes as AdminCodeRecord[]) : []);
      } catch {
        setActionError('تعذر الاتصال بالخادم أثناء جلب الأكواد.');
      }
    },
    []
  );

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (token) {
      fetchCodes(token, mode);
    }
  }, [token, mode, fetchCodes]);

  async function handleSaveServerUrl(e: FormEvent) {
    e.preventDefault();
    const cleaned = serverUrlInput.trim().replace(/\/+$/, '');
    setApiBaseUrl(cleaned);
    setServerUrlInput(cleaned);
    setToken(null);
    setCodes([]);
    setPassword('');
    setPasswordConfirm('');
    await fetchStatus(cleaned);
  }

  async function handleSetup(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const cleaned = password.trim();
    const cleanedConfirm = passwordConfirm.trim();

    if (cleaned.length < 6) {
      setAuthError('كلمة مرور المدير يجب أن لا تقل عن 6 أحرف أو أرقام.');
      return;
    }
    if (cleaned !== cleanedConfirm) {
      setAuthError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'offline') {
        saveLocalAdminCredential(cleaned);
        setConfigured(true);
        setPassword('');
        setPasswordConfirm('');
        setToken('offline-session');
        return;
      }

      const res = await fetch(buildApiUrl('/api/admin/setup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: cleaned }),
      });
      const data = await safeParseJson(res);
      if (!res.ok || !data || typeof data.token !== 'string') {
        setAuthError(
          (typeof data?.error === 'string' && data.error) || 'تعذر إعداد كلمة المرور على الخادم.'
        );
        return;
      }
      setConfigured(true);
      setPassword('');
      setPasswordConfirm('');
      setToken(data.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setAuthError(
        msg
          ? `حدث خطأ أثناء الاتصال: ${msg}`
          : 'تعذر الاتصال بالخادم. تحقق من الإنترنت أو استخدم الوضع المحلي.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const cleaned = password.trim();

    if (!cleaned) {
      setAuthError('يرجى إدخال كلمة مرور المدير.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'offline') {
        const ok = verifyLocalAdminCredential(cleaned);
        if (!ok) {
          setAuthError('كلمة مرور المدير غير صحيحة. تأكد من الإدخال وحاول مرة أخرى.');
          return;
        }
        setPassword('');
        setToken('offline-session');
        return;
      }

      const res = await fetch(buildApiUrl('/api/admin/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: cleaned }),
      });
      const data = await safeParseJson(res);
      if (!res.ok || !data || typeof data.token !== 'string') {
        setAuthError(
          (typeof data?.error === 'string' && data.error) ||
            'كلمة مرور المدير غير صحيحة أو تعذّر التحقق من الخادم.'
        );
        return;
      }
      setPassword('');
      setToken(data.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setAuthError(
        msg
          ? `تعذر الاتصال بالخادم (${msg}). داخل ملف APK المحلي أضف رابط الخادم أو استخدم الوضع المحلي.`
          : 'تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    if (mode === 'server' && token) {
      await fetch(buildApiUrl('/api/admin/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    setToken(null);
    setCodes([]);
    setActionError(null);
  }

  async function handleCreateCode(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setCreating(true);
    setActionError(null);
    try {
      const durationHours =
        durationChoice === 'lifetime'
          ? null
          : durationChoice === 'custom'
            ? Math.max(1, Number(customHours) || 24)
            : Number(durationChoice);

      const finalLabel = label.trim() || 'كود تفعيل زمردة';

      if (mode === 'offline') {
        const current = loadLocalCodes();
        let code = generateActivationCodeString();
        while (current.some((c) => c.code === code)) {
          code = generateActivationCodeString();
        }
        const entry: LocalStoredCode = {
          code,
          label: finalLabel,
          durationHours,
          durationLabel: formatCodeDurationLabel(durationHours),
          createdAt: new Date().toISOString(),
          expiresAt: null,
          activatedAt: null,
          boundDeviceId: null,
          revoked: false,
        };
        const next = [entry, ...current];
        saveLocalCodes(next);
        setCodes(next.map(mapLocalCodeToRecord));
        setLabel('');
        return;
      }

      const res = await fetch(buildApiUrl('/api/admin/codes'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          label: finalLabel,
          durationHours,
        }),
      });
      const data = await safeParseJson(res);
      if (!res.ok || !data || !data.code) {
        setActionError(
          (typeof data?.error === 'string' && data.error) || 'تعذر إنشاء الكود، حاول مرة أخرى.'
        );
        return;
      }
      setCodes((prev) => [data.code as AdminCodeRecord, ...prev]);
      setLabel('');
    } catch {
      setActionError('حدث خطأ أثناء إنشاء الكود.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(code: string) {
    if (!token) return;
    setActionError(null);
    try {
      if (mode === 'offline') {
        const next = loadLocalCodes().map((item) =>
          item.code === code ? { ...item, revoked: true } : item
        );
        saveLocalCodes(next);
        setCodes(next.map(mapLocalCodeToRecord));
        return;
      }

      const res = await fetch(buildApiUrl(`/api/admin/codes/${encodeURIComponent(code)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setActionError('تعذر إلغاء الكود على الخادم.');
        return;
      }
      setCodes((prev) =>
        prev.map((item) => (item.code === code ? { ...item, status: 'revoked' } : item))
      );
    } catch {
      setActionError('تعذر الاتصال بالخادم أثناء إلغاء الكود.');
    }
  }

  async function handleCopy(code: string) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        setCopiedCode(code);
        window.setTimeout(() => setCopiedCode(null), 2000);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setActionError('تعذر النسخ تلقائياً، انسخ الكود يدوياً.');
    }
  }

  if (statusLoading) {
    return (
      <div className="py-16 text-center text-sm text-[#5B726B]">جارٍ التحقق من حالة لوحة المدير...</div>
    );
  }

  if (!token) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white rounded-3xl p-7 sm:p-8 border border-[#E2ECE8] shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#0F2922]">
              {configured ? 'دخول المدير لإدارة الأكواد' : 'إعداد كلمة مرور المدير لأول مرة'}
            </h1>
            <p className="text-sm text-[#475D57]">
              {configured
                ? 'أدخل كلمة مرور المدير لإنشاء أكواد التفعيل وتحديد مدة صلاحيتها.'
                : mode === 'offline'
                  ? 'أنشئ كلمة مرور محلية خاصة بك لإدارة أكواد التفعيل داخل التطبيق بدون إنترنت.'
                  : 'أنشئ كلمة مرور خاصة بك لحماية إصدار أكواد التفعيل (تُحفظ مشفّرة على الخادم).'}
            </p>
          </div>

          {serverNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-start gap-2 leading-relaxed">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{serverNotice}</span>
            </div>
          )}

          <form onSubmit={configured ? handleLogin : handleSetup} className="space-y-4">
            <div>
              <label htmlFor="admin-pass" className="block text-sm font-medium text-[#0F2922] mb-1.5">
                كلمة مرور المدير
              </label>
              <input
                id="admin-pass"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="••••••••"
                className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {!configured && (
              <div>
                <label
                  htmlFor="admin-pass-confirm"
                  className="block text-sm font-medium text-[#0F2922] mb-1.5"
                >
                  تأكيد كلمة مرور المدير
                </label>
                <input
                  id="admin-pass-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={passwordConfirm}
                  onChange={(e) => {
                    setPasswordConfirm(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder="••••••••"
                  className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-800"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold transition-colors"
            >
              {submitting
                ? 'جارٍ التحقق...'
                : configured
                  ? 'دخول المدير'
                  : 'حفظ كلمة المرور والدخول'}
            </button>
          </form>

          <div className="pt-3 border-t border-[#EEF3F1] space-y-3">
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="w-full text-center text-xs text-emerald-800 hover:text-emerald-950 inline-flex items-center justify-center gap-1.5"
            >
              <Server className="w-3.5 h-3.5" />
              <span>{showServerConfig ? 'إخفاء إعداد رابط الخادم' : 'ربط رابط خادم الأكواد (اختياري)'}</span>
            </button>

            {showServerConfig && (
              <form onSubmit={handleSaveServerUrl} className="space-y-2">
                <input
                  type="url"
                  value={serverUrlInput}
                  onChange={(e) => setServerUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full h-10 px-3 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-xs font-mono dir-ltr text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  className="w-full h-9 rounded-lg border border-[#CBD8D3] bg-white hover:bg-[#F2F8F5] text-xs font-medium text-[#0F2922]"
                >
                  حفظ وإعادة الفحص
                </button>
              </form>
            )}
          </div>

          <button
            type="button"
            onClick={onBack}
            className="w-full text-center text-sm text-[#5B726B] hover:text-[#0F2922]"
          >
            العودة إلى زمردة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2922]">لوحة المدير — أكواد التفعيل</h1>
          <p className="text-sm text-[#475D57] mt-1">
            {mode === 'offline'
              ? 'الوضع المحلي: تُحفظ الأكواد على هذا الجهاز وتعمل فوراً في شاشة التفعيل بدون إنترنت.'
              : 'أنشئ أكواد تفعيل وحدد مدة صلاحية كل كود. يتحقق التطبيق عبر الإنترنت لحظة التفعيل فقط ثم يعمل Offline بالكامل.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-4 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F2F8F5] text-sm font-medium text-[#0F2922]"
          >
            العودة للتطبيق
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="h-10 px-4 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-sm font-medium inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            خروج
          </button>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
        >
          {actionError}
        </div>
      )}

      {/* Create code form */}
      <form
        onSubmit={handleCreateCode}
        className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-4">
          <label htmlFor="code-label" className="block text-sm font-medium text-[#0F2922] mb-1.5">
            وصف الكود / اسم المستخدم
          </label>
          <input
            id="code-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="مثال: جهاز العائلة - أحمد"
            className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="md:col-span-3">
          <label htmlFor="code-duration" className="block text-sm font-medium text-[#0F2922] mb-1.5">
            مدة الصلاحية
          </label>
          <select
            id="code-duration"
            value={durationChoice}
            onChange={(e) => setDurationChoice(e.target.value)}
            className="w-full h-11 px-3 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            {DURATION_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.hours === null ? 'lifetime' : String(opt.hours)}>
                {opt.label}
              </option>
            ))}
            <option value="custom">مدة مخصصة بالساعات</option>
          </select>
        </div>

        {durationChoice === 'custom' && (
          <div className="md:col-span-2">
            <label htmlFor="custom-hours" className="block text-sm font-medium text-[#0F2922] mb-1.5">
              عدد الساعات
            </label>
            <input
              id="custom-hours"
              type="number"
              min={1}
              value={customHours}
              onChange={(e) => setCustomHours(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        )}

        <div className={durationChoice === 'custom' ? 'md:col-span-3' : 'md:col-span-5'}>
          <button
            type="submit"
            disabled={creating}
            className="w-full h-11 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'جارٍ الإنشاء...' : 'إنشاء كود تفعيل جديد'}</span>
          </button>
        </div>
      </form>

      {/* Codes table */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-4">
        <div className="flex items-center gap-2 text-[#0F2922]">
          <KeyRound className="w-5 h-5 text-emerald-700" />
          <h2 className="text-lg font-bold">الأكواد المُصدرة ({codes.length})</h2>
        </div>

        {codes.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#5B726B]">
            لم يتم إنشاء أي كود تفعيل بعد. استخدم النموذج أعلاه لإصدار أول كود.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right border-collapse">
              <thead>
                <tr className="border-b border-[#E2ECE8] text-xs text-[#5B726B]">
                  <th className="py-3 px-3 font-semibold">الكود</th>
                  <th className="py-3 px-3 font-semibold">الوصف</th>
                  <th className="py-3 px-3 font-semibold">المدة</th>
                  <th className="py-3 px-3 font-semibold">الحالة</th>
                  <th className="py-3 px-3 font-semibold">الانتهاء</th>
                  <th className="py-3 px-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F1]">
                {codes.map((item) => (
                  <tr key={item.code} className="hover:bg-[#F9FCFB]">
                    <td className="py-3.5 px-3 font-mono font-semibold text-[#0F2922] dir-ltr text-right whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="py-3.5 px-3 text-[#354E47]">{item.label}</td>
                    <td className="py-3.5 px-3 text-[#354E47] whitespace-nowrap">{item.durationLabel}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-xs font-semibold">
                      <span
                        className={
                          item.status === 'active'
                            ? 'text-emerald-800'
                            : item.status === 'available'
                              ? 'text-sky-800'
                              : 'text-red-700'
                        }
                      >
                        {STATUS_LABEL[item.status]}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#5B726B] tabular-nums whitespace-nowrap">
                      {item.expiresAt
                        ? new Date(item.expiresAt).toLocaleDateString('ar')
                        : item.durationHours === null
                          ? 'مدى الحياة'
                          : 'يبدأ عند التفعيل'}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(item.code)}
                          className="h-8 px-2.5 rounded-lg border border-[#CBD8D3] bg-white hover:bg-emerald-50 text-xs font-medium text-[#0F2922] inline-flex items-center gap-1"
                        >
                          {copiedCode === item.code ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              تم النسخ
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              نسخ
                            </>
                          )}
                        </button>
                        {item.status !== 'revoked' && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(item.code)}
                            aria-label="إلغاء الكود"
                            className="h-8 w-8 rounded-lg border border-[#E2ECE8] hover:bg-red-50 hover:border-red-200 text-[#5B726B] hover:text-red-700 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
