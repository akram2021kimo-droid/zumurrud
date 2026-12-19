import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ACTIVATION_CODES_COLLECTION,
  ADMIN_EMAIL_ALLOWLIST,
  ADMINS_COLLECTION,
  auth,
  computeExpiryIso,
  db,
  formatCodeDurationLabel,
  generateActivationCodeString,
  handleFirestoreError,
  LABEL_MAX_LENGTH,
  OperationType,
} from '../lib/firebase';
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

interface RawFirestoreCodeDoc {
  code: string;
  label: string;
  durationHours: number | null;
  durationLabel?: string;
  createdAt?: Timestamp | null;
  activatedAt?: Timestamp | null;
  boundDeviceId?: string | null;
  revoked?: boolean;
}

function mapDocToRecord(docId: string, data: RawFirestoreCodeDoc): AdminCodeRecord {
  const durationHours = typeof data.durationHours === 'number' ? data.durationHours : null;
  const createdMillis =
    data.createdAt && typeof data.createdAt.toMillis === 'function'
      ? data.createdAt.toMillis()
      : Date.now();
  const activatedMillis =
    data.activatedAt && typeof data.activatedAt.toMillis === 'function'
      ? data.activatedAt.toMillis()
      : null;
  const expiresAt = computeExpiryIso(activatedMillis, durationHours);
  const revoked = data.revoked === true;
  const isExpired = expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();

  let status: AdminCodeRecord['status'] = 'available';
  if (revoked) {
    status = 'revoked';
  } else if (activatedMillis !== null) {
    status = isExpired ? 'expired' : 'active';
  }

  return {
    code: data.code || docId,
    label: data.label || 'كود تفعيل زمردة',
    durationHours,
    durationLabel:
      typeof data.durationLabel === 'string' && data.durationLabel.trim()
        ? data.durationLabel
        : formatCodeDurationLabel(durationHours),
    createdAt: new Date(createdMillis).toISOString(),
    expiresAt,
    activatedAt: activatedMillis !== null ? new Date(activatedMillis).toISOString() : null,
    boundDeviceId: data.boundDeviceId ?? null,
    status,
  };
}

function getArabicAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    case 'auth/invalid-email':
      return 'صيغة البريد الإلكتروني غير صحيحة.';
    case 'auth/too-many-requests':
      return 'محاولات دخول متكررة. انتظر قليلاً ثم حاول مجدداً.';
    case 'auth/operation-not-allowed':
      return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل بعد في Firebase Console.';
    case 'auth/user-disabled':
      return 'تم تعطيل هذا الحساب من قِبل مدير المشروع.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بخادم المصادقة. تأكد من الاتصال بالإنترنت.';
    default:
      return 'تعذر تسجيل الدخول. تأكد من البيانات والاتصال بالإنترنت.';
  }
}

export function AdminPanelView({ onBack }: AdminPanelViewProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminUser, setIsAdminUser] = useState<boolean | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [checkingVerify, setCheckingVerify] = useState(false);

  const [codes, setCodes] = useState<AdminCodeRecord[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [label, setLabel] = useState('');
  const [durationChoice, setDurationChoice] = useState<string>('720');
  const [customHours, setCustomHours] = useState('48');
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setIsAdminUser(null);
        setCodes([]);
      }
    });
    return () => unsub();
  }, []);

  const checkAdminRole = useCallback(async (currentUser: User) => {
    if (!currentUser.emailVerified) {
      setIsAdminUser(false);
      return false;
    }
    if ((currentUser.email ?? '').toLowerCase() === ADMIN_EMAIL_ALLOWLIST) {
      setIsAdminUser(true);
      return true;
    }
    try {
      const adminSnap = await getDoc(doc(db, ADMINS_COLLECTION, currentUser.uid));
      const allowed = adminSnap.exists();
      setIsAdminUser(allowed);
      return allowed;
    } catch {
      setIsAdminUser(false);
      return false;
    }
  }, []);

  const fetchCodes = useCallback(async () => {
    setLoadingCodes(true);
    setActionError(null);
    try {
      const q = query(
        collection(db, ACTIVATION_CODES_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(100)
      );
      const snap = await getDocs(q);
      const rows = snap.docs.map((d) => mapDocToRecord(d.id, d.data() as RawFirestoreCodeDoc));
      setCodes(rows);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, ACTIVATION_CODES_COLLECTION);
      } catch {
        setActionError('تعذر تحميل قائمة الأكواد. تأكد من صلاحيات المدير والاتصال بالإنترنت.');
      }
    } finally {
      setLoadingCodes(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setIsAdminUser(null);
    checkAdminRole(user).then((allowed) => {
      if (active && allowed) {
        fetchCodes();
      }
    });
    return () => {
      active = false;
    };
  }, [user, checkAdminRole, fetchCodes]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const cleanedEmail = email.trim();
    const cleanedPassword = password.trim();
    if (!cleanedEmail || !cleanedPassword) {
      setAuthError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setAuthError('يلزم الاتصال بالإنترنت لتسجيل دخول المدير.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, cleanedEmail, cleanedPassword);
      setPassword('');
    } catch (err) {
      console.error('Admin auth error:', err);
      setAuthError(getArabicAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendVerification() {
    if (!user) return;
    setVerifyMessage(null);
    setCheckingVerify(true);
    try {
      await sendEmailVerification(user);
      setVerifyMessage('تم إرسال رابط التفعيل إلى بريدك الإلكتروني. افتحه ثم اضغط "تحديث الحالة".');
    } catch (err) {
      console.error('Verification email error:', err);
      setVerifyMessage('تعذر إرسال رابط التفعيل الآن. حاول بعد قليل.');
    } finally {
      setCheckingVerify(false);
    }
  }

  async function handleRefreshVerification() {
    if (!user) return;
    setVerifyMessage(null);
    setCheckingVerify(true);
    try {
      await user.reload();
      const refreshed = auth.currentUser;
      if (refreshed?.emailVerified) {
        const allowed = await checkAdminRole(refreshed);
        if (allowed) {
          await fetchCodes();
        }
      } else {
        setVerifyMessage('لم يتم تأكيد البريد الإلكتروني بعد. تأكد من الضغط على الرابط في بريدك.');
      }
    } catch {
      setVerifyMessage('تعذر تحديث حالة الحساب. تأكد من الاتصال بالإنترنت.');
    } finally {
      setCheckingVerify(false);
    }
  }

  async function handleLogout() {
    await signOut(auth).catch(() => undefined);
    setCodes([]);
    setActionError(null);
    setVerifyMessage(null);
  }

  async function handleCreateCode(e: FormEvent) {
    e.preventDefault();
    if (!user || !isAdminUser) return;
    setCreating(true);
    setActionError(null);
    try {
      const cleanedLabel = (label.trim() || 'كود تفعيل زمردة').slice(0, LABEL_MAX_LENGTH);
      const durationHours =
        durationChoice === 'lifetime'
          ? null
          : durationChoice === 'custom'
            ? Math.min(87600, Math.max(1, Math.round(Number(customHours) || 24)))
            : Number(durationChoice);
      const durationLabel = formatCodeDurationLabel(durationHours);

      // Generate a unique code ID
      let newCode = generateActivationCodeString();
      for (let attempt = 0; attempt < 5; attempt++) {
        const existing = await getDoc(doc(db, ACTIVATION_CODES_COLLECTION, newCode));
        if (!existing.exists()) break;
        newCode = generateActivationCodeString();
      }

      const codeRef = doc(db, ACTIVATION_CODES_COLLECTION, newCode);
      await setDoc(codeRef, {
        code: newCode,
        label: cleanedLabel,
        durationHours,
        durationLabel,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        activatedAt: null,
        boundDeviceId: null,
        revoked: false,
      });

      const localRow: AdminCodeRecord = {
        code: newCode,
        label: cleanedLabel,
        durationHours,
        durationLabel,
        createdAt: new Date().toISOString(),
        expiresAt: null,
        activatedAt: null,
        boundDeviceId: null,
        status: 'available',
      };
      setCodes((prev) => [localRow, ...prev]);
      setLabel('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, ACTIVATION_CODES_COLLECTION);
      } catch {
        setActionError('تعذر إنشاء الكود في قاعدة البيانات. تأكد من الصلاحيات والاتصال بالإنترنت.');
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(code: string) {
    if (!user || !isAdminUser) return;
    setActionError(null);
    try {
      const codeRef = doc(db, ACTIVATION_CODES_COLLECTION, code);
      await updateDoc(codeRef, {
        revoked: true,
        updatedAt: serverTimestamp(),
      });
      setCodes((prev) =>
        prev.map((item) => (item.code === code ? { ...item, status: 'revoked' } : item))
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `${ACTIVATION_CODES_COLLECTION}/${code}`);
      } catch {
        setActionError('تعذر إلغاء الكود في قاعدة البيانات.');
      }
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
      // Fallback below for Android WebView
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

  if (!authReady) {
    return (
      <div className="py-16 text-center text-sm text-[#5B726B]">جارٍ التحقق من جلسة المدير...</div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white rounded-3xl p-7 sm:p-8 border border-[#E2ECE8] shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#0F2922]">دخول المدير لإدارة الأكواد</h1>
            <p className="text-sm text-[#475D57]">
              سجّل الدخول بحساب المدير المعتمد في Firebase لإصدار أو إلغاء أكواد التفعيل.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-medium text-[#0F2922] mb-1.5">
                البريد الإلكتروني للمدير
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="admin@example.com"
                className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] dir-ltr text-left focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-sm font-medium text-[#0F2922] mb-1.5">
                كلمة المرور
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
              {submitting ? 'جارٍ تسجيل الدخول...' : 'دخول المدير'}
            </button>
          </form>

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

  if (!user.emailVerified) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white rounded-3xl p-7 sm:p-8 border border-[#E2ECE8] shadow-sm space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <MailCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#0F2922]">تأكيد البريد الإلكتروني مطلوب</h1>
          <p className="text-sm text-[#475D57] leading-relaxed">
            لحماية لوحة المدير، يرجى تأكيد البريد الإلكتروني{' '}
            <span className="dir-ltr font-mono text-[#0F2922]">{user.email}</span> قبل إدارة
            الأكواد.
          </p>
          {verifyMessage && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-900">
              {verifyMessage}
            </div>
          )}
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              disabled={checkingVerify}
              onClick={handleSendVerification}
              className="w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              إرسال رابط التأكيد
            </button>
            <button
              type="button"
              disabled={checkingVerify}
              onClick={handleRefreshVerification}
              className="w-full h-11 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F2F8F5] text-sm font-medium text-[#0F2922]"
            >
              تحديث الحالة
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-11 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-sm font-medium"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isAdminUser === null) {
    return (
      <div className="py-16 text-center text-sm text-[#5B726B]">جارٍ التحقق من صلاحيات المدير...</div>
    );
  }

  if (!isAdminUser) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white rounded-3xl p-7 sm:p-8 border border-[#E2ECE8] shadow-sm space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#0F2922]">غير مصرّح بالوصول</h1>
          <p className="text-sm text-[#475D57] leading-relaxed">
            هذا الحساب لا يملك صلاحية المدير لإصدار الأكواد.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-11 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-sm font-medium"
            >
              تسجيل الخروج
            </button>
            <button
              type="button"
              onClick={onBack}
              className="w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
            >
              العودة إلى زمردة
            </button>
          </div>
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
            الحساب الحالي: <span className="dir-ltr font-mono text-[#0F2922]">{user.email}</span> ·
            تُحفظ الأكواد في Firestore وتعمل الأجهزة بعدها Offline بالكامل.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchCodes}
            disabled={loadingCodes}
            className="h-10 px-4 rounded-xl border border-[#CBD8D3] bg-white hover:bg-[#F2F8F5] text-sm font-medium text-[#0F2922] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-4 h-4 ${loadingCodes ? 'animate-spin' : ''}`} />
            تحديث
          </button>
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
            maxLength={LABEL_MAX_LENGTH}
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
              max={87600}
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

        {loadingCodes && codes.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#5B726B]">جارٍ تحميل الأكواد...</div>
        ) : codes.length === 0 ? (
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
                  <th className="py-3 px-3 font-semibold">الجهاز</th>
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
                    <td className="py-3.5 px-3 text-xs font-mono text-[#5B726B] dir-ltr text-right whitespace-nowrap">
                      {item.boundDeviceId ?? '—'}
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
