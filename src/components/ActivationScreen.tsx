import { FormEvent, useState } from 'react';
import { doc, getDocFromServer, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { ArrowLeft, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import {
  ACTIVATION_CODES_COLLECTION,
  CODE_PATTERN,
  computeExpiryIso,
  db,
  DEVICE_ID_PATTERN,
  formatCodeDurationLabel,
} from '../lib/firebase';
import { sha256Hex } from '../lib/storage';
import type { LocalLicense } from '../lib/types';
import { AppLogo } from './AppLogo';

interface ActivationScreenProps {
  deviceId: string;
  onActivated: (license: LocalLicense) => void;
  onOpenAdmin: () => void;
}

const HIDE_ADMIN_UI =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env !== 'undefined' &&
  import.meta.env.VITE_HIDE_ADMIN_UI === 'true';

const OFFLINE_ERROR_MESSAGE = 'يلزم الاتصال بالإنترنت للتفعيل لأول مرة';

interface FirestoreActivationDoc {
  code: string;
  label: string;
  durationHours: number | null;
  durationLabel?: string;
  activatedAt?: Timestamp | null;
  boundDeviceId?: string | null;
  revoked?: boolean;
}

function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable')
  );
}

function buildLocalLicense(
  code: string,
  label: string,
  durationHours: number | null,
  durationLabel: string,
  deviceId: string,
  activatedAtMillis: number
): LocalLicense {
  const activatedAt = new Date(activatedAtMillis).toISOString();
  const expiresAt = computeExpiryIso(activatedAtMillis, durationHours);
  const signature = sha256Hex(`${code}|${deviceId}|${activatedAt}|${expiresAt ?? 'lifetime'}|zamurrada`);
  return {
    code,
    label,
    deviceId,
    activatedAt,
    expiresAt,
    durationLabel,
    signature,
    verifiedOffline: true,
  };
}

export function ActivationScreen({
  deviceId,
  onActivated,
  onOpenAdmin,
}: ActivationScreenProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setError('يرجى إدخال كود التفعيل.');
      return;
    }

    if (!CODE_PATTERN.test(cleaned)) {
      setError('صيغة كود التفعيل غير صحيحة. يجب أن تكون بصيغة ZM-XXXX-XXXX.');
      return;
    }

    if (!DEVICE_ID_PATTERN.test(deviceId)) {
      setError('تعذر قراءة معرّف الجهاز الحالي. أعد تشغيل التطبيق وحاول مرة أخرى.');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError(OFFLINE_ERROR_MESSAGE);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const codeRef = doc(db, ACTIVATION_CODES_COLLECTION, cleaned);
      const snap = await getDocFromServer(codeRef);

      if (!snap.exists()) {
        setError('كود التفعيل غير موجود. اطلب كوداً صحيحاً من المدير.');
        return;
      }

      const data = snap.data() as FirestoreActivationDoc;
      if (data.revoked === true) {
        setError('تم إلغاء هذا الكود من قِبل المدير.');
        return;
      }

      const durationHours = typeof data.durationHours === 'number' ? data.durationHours : null;
      const durationLabel =
        typeof data.durationLabel === 'string' && data.durationLabel.trim()
          ? data.durationLabel
          : formatCodeDurationLabel(durationHours);
      const label = typeof data.label === 'string' && data.label.trim() ? data.label : 'ترخيص زمردة';

      // Already bound to a device
      if (data.boundDeviceId) {
        if (data.boundDeviceId !== deviceId) {
          setError('هذا الكود مفعّل بالفعل على جهاز آخر.');
          return;
        }
        const existingMillis =
          data.activatedAt && typeof data.activatedAt.toMillis === 'function'
            ? data.activatedAt.toMillis()
            : Date.now();
        const existingExpiry = computeExpiryIso(existingMillis, durationHours);
        if (existingExpiry && new Date(existingExpiry).getTime() <= Date.now()) {
          setError('انتهت صلاحية هذا الكود. اطلب كوداً جديداً من المدير.');
          return;
        }
        onActivated(
          buildLocalLicense(cleaned, label, durationHours, durationLabel, deviceId, existingMillis)
        );
        return;
      }

      // First-time atomic activation claim bound to this deviceId
      await updateDoc(codeRef, {
        boundDeviceId: deviceId,
        activatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      let activatedMillis = Date.now();
      try {
        const refreshed = await getDocFromServer(codeRef);
        const refreshedData = refreshed.data() as FirestoreActivationDoc | undefined;
        if (refreshedData?.activatedAt && typeof refreshedData.activatedAt.toMillis === 'function') {
          activatedMillis = refreshedData.activatedAt.toMillis();
        }
      } catch {
        // Claim already committed on Firestore; fall back to local clock for offline copy
      }

      onActivated(
        buildLocalLicense(cleaned, label, durationHours, durationLabel, deviceId, activatedMillis)
      );
    } catch (err) {
      console.error('Activation error:', err);
      if (isNetworkError(err)) {
        setError(OFFLINE_ERROR_MESSAGE);
      } else {
        const errCode =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (errCode === 'permission-denied') {
          setError('تعذر تفعيل هذا الكود. قد يكون مستخدماً بالفعل أو ملغى من قِبل المدير.');
        } else {
          setError('حدث خطأ أثناء التحقق من الكود. تأكد من الاتصال بالإنترنت وحاول مجدداً.');
        }
      }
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
        {!HIDE_ADMIN_UI && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="text-sm font-medium text-emerald-800 hover:text-emerald-950 underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[40px] px-2"
          >
            لوحة المدير
          </button>
        )}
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
              <span>يُربط الكود بمعرّف جهازك مرة واحدة ويُحفظ محلياً دون الحاجة لإعادة الاتصال.</span>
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
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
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
            {!HIDE_ADMIN_UI && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="font-medium text-emerald-700 hover:text-emerald-900 underline underline-offset-4"
              >
                دخول المدير لإصدار كود
              </button>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
