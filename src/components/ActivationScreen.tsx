import { FormEvent, useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import { buildApiUrl, loadLocalCodes, saveLocalCodes, sha256Hex } from '../lib/storage';
import type { LocalLicense } from '../lib/types';
import { AppLogo } from './AppLogo';

interface ActivationScreenProps {
  deviceId: string;
  onActivated: (license: LocalLicense) => void;
  onOpenAdmin: () => void;
}

export function ActivationScreen({
  deviceId,
  onActivated,
  onOpenAdmin,
}: ActivationScreenProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function tryActivateOffline(cleaned: string): { ok: true; license: LocalLicense } | { ok: false; error?: string } {
    const codes = loadLocalCodes();
    const record = codes.find((c) => c.code.toUpperCase() === cleaned);
    if (!record) return { ok: false };
    if (record.revoked) return { ok: false, error: 'تم إلغاء هذا الكود من قِبل المدير.' };
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
      return { ok: false, error: 'انتهت مدة صلاحية هذا الكود.' };
    }
    if (record.boundDeviceId && record.boundDeviceId !== deviceId) {
      return { ok: false, error: 'هذا الكود مفعّل بالفعل على جهاز آخر.' };
    }
    if (!record.activatedAt) {
      record.activatedAt = new Date().toISOString();
      record.boundDeviceId = deviceId;
      record.expiresAt =
        record.durationHours !== null
          ? new Date(Date.now() + record.durationHours * 3600 * 1000).toISOString()
          : null;
      saveLocalCodes(codes);
    }
    const signature = sha256Hex(
      `${record.code}|${record.boundDeviceId ?? deviceId}|${record.activatedAt}|${record.expiresAt ?? 'LIFETIME'}`
    );
    return {
      ok: true,
      license: {
        code: record.code,
        label: record.label,
        deviceId: record.boundDeviceId ?? deviceId,
        activatedAt: record.activatedAt,
        expiresAt: record.expiresAt,
        durationLabel: record.durationLabel,
        signature,
        verifiedOffline: true,
      },
    };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setError('يرجى إدخال كود التفعيل.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl('/api/activation/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleaned, deviceId }),
      });
      const text = await res.text();
      let data: { error?: string; license?: LocalLicense } | null = null;
      try {
        data = text ? (JSON.parse(text) as { error?: string; license?: LocalLicense }) : null;
      } catch {
        data = null;
      }
      if (res.ok && data?.license) {
        onActivated(data.license);
        return;
      }
      if (data?.error) {
        setError(data.error);
        return;
      }
      throw new Error('offline-fallback');
    } catch {
      const localResult = tryActivateOffline(cleaned);
      if (localResult.ok) {
        onActivated(localResult.license);
        return;
      }
      setError(
        localResult.error ||
          'يتطلب التفعيل عبر الخادم اتصالاً بالإنترنت، أو يمكنك إصدار كود محلي من لوحة المدير.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7FAF9] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <AppLogo size={36} className="rounded-lg" />
          <span className="font-display text-xl font-bold text-[#0F2922] whitespace-nowrap shrink-0">
            زمردة
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenAdmin}
          className="text-sm font-medium text-emerald-800 hover:text-emerald-950 underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[40px] px-2"
        >
          لوحة المدير
        </button>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <section className="lg:col-span-6 space-y-6">
          <div className="flex items-center gap-4">
            <AppLogo size={76} className="rounded-2xl shadow-sm" />
            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0F2922] leading-tight">
                أهلاً بك في زمردة
              </h1>
              <p className="text-sm text-[#475D57] mt-1">
                تطبيق تعليمي ذكي يعمل فوق الألعاب المختارة بدون إنترنت
              </p>
            </div>
          </div>

          <p className="text-base text-[#354E47] leading-relaxed max-w-lg">
            أدخل كود التفعيل الذي حصلت عليه من المدير لمرة واحدة فقط. بعد حفظ الصلاحية محلياً على
            جهازك، يعمل تطبيق زمردة بالكامل بدون الحاجة إلى اتصال بالإنترنت.
          </p>

          <div className="space-y-3 pt-2 border-t border-[#E2ECE8]">
            <div className="flex items-start gap-3 text-sm text-[#354E47]">
              <WifiOff className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <span>اتصال الإنترنت مطلوب لحظة التفعيل فقط، بعدها يعمل التطبيق Offline بالكامل.</span>
            </div>
            <div className="flex items-start gap-3 text-sm text-[#354E47]">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <span>يُحفظ الترخيص محلياً على هذا الجهاز برقم تعريف خاص.</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white rounded-3xl p-7 sm:p-9 border border-[#E2ECE8] shadow-sm">
          <div className="flex items-center gap-2.5 text-[#0F2922] mb-2">
            <KeyRound className="w-5 h-5 text-emerald-700" />
            <h2 className="text-xl font-bold">تفعيل زمردة</h2>
          </div>
          <p className="text-sm text-[#475D57] mb-6">
            أدخل كود التفعيل بصيغة <span className="dir-ltr font-mono text-[#0F2922]">ZM-XXXX-XXXX</span>
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="activation-code" className="block text-sm font-medium text-[#0F2922] mb-2">
                كود التفعيل
              </label>
              <input
                id="activation-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ZM-ABCD-1234"
                autoComplete="off"
                className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] font-mono text-lg text-center tracking-widest dir-ltr focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors"
            >
              <span>{loading ? 'جارٍ التحقق...' : 'تفعيل التطبيق'}</span>
              {!loading && <ArrowLeft className="w-4 h-4" />}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#E2ECE8] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5B726B]">
            <span>
              معرّف الجهاز: <span className="dir-ltr font-mono text-[#0F2922]">{deviceId}</span>
            </span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="font-medium text-emerald-700 hover:text-emerald-900 underline underline-offset-4"
            >
              دخول المدير لإصدار كود
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
