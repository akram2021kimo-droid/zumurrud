import type {
  AppSettings,
  AttemptRecord,
  LocalLicense,
  ManagedAppItem,
  QuestionItem,
} from './types';

const KEYS = {
  QUESTIONS: 'zamurrada_questions_v1',
  ATTEMPTS: 'zamurrada_attempts_v1',
  SETTINGS: 'zamurrada_settings_v1',
  LICENSE: 'zamurrada_license_v1',
  DEVICE_ID: 'zamurrada_device_id_v1',
};

export const DEFAULT_APPS: ManagedAppItem[] = [
  { packageName: 'com.roblox.client', name: 'Roblox', category: 'game', selected: true },
  { packageName: 'com.tencent.ig', name: 'PUBG Mobile', category: 'game', selected: true },
  { packageName: 'com.dts.freefireth', name: 'Free Fire', category: 'game', selected: false },
  { packageName: 'com.kiloo.subwaysurf', name: 'Subway Surfers', category: 'game', selected: true },
  { packageName: 'com.mojang.minecraftpe', name: 'Minecraft', category: 'game', selected: false },
  { packageName: 'com.supercell.brawlstars', name: 'Brawl Stars', category: 'game', selected: false },
  { packageName: 'com.supercell.clashroyale', name: 'Clash Royale', category: 'game', selected: false },
  { packageName: 'com.king.candycrushsaga', name: 'Candy Crush Saga', category: 'game', selected: false },
  { packageName: 'com.innersloth.spacemafia', name: 'Among Us', category: 'game', selected: false },
  { packageName: 'com.google.android.youtube', name: 'YouTube', category: 'video', selected: true },
  { packageName: 'com.zhiliaoapp.musically', name: 'TikTok', category: 'social', selected: false },
  { packageName: 'com.instagram.android', name: 'Instagram', category: 'social', selected: false },
];

export const DEFAULT_SETTINGS: AppSettings = {
  serviceEnabled: true,
  intervalMinutes: 5,
  intervalUnit: 'minutes',
  intervalValue: 5,
  selectedPackages: [
    'com.roblox.client',
    'com.tencent.ig',
    'com.kiloo.subwaysurf',
    'com.google.android.youtube',
  ],
  customApps: [],
  soundEnabled: true,
  vibrationEnabled: true,
  pinHash: null,
  pinSalt: null,
};

export const STARTER_QUESTIONS: QuestionItem[] = [
  {
    id: 'q-hilal',
    prompt: 'ما الكلمة التي تطلق على أول ظهور للقمر في بداية الشهر الهجري؟',
    answer: 'الهلال',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    totalAttempts: 3,
    totalErrors: 1,
    lastDurationSec: 14,
    totalDurationSec: 46,
    lastAttemptErrors: 0,
    solvedCount: 3,
  },
  {
    id: 'q-school',
    prompt: 'أين يذهب الطلاب صباحاً لتعلّم القراءة والكتابة والعلوم؟',
    answer: 'المدرسة',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    totalAttempts: 2,
    totalErrors: 0,
    lastDurationSec: 11,
    totalDurationSec: 25,
    lastAttemptErrors: 0,
    solvedCount: 2,
  },
  {
    id: 'q-pillars',
    prompt: 'اذكر جملة من ثلاث كلمات تصف فائدة القراءة.',
    answer: 'القراءة تنير العقول',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    totalAttempts: 1,
    totalErrors: 2,
    lastDurationSec: 38,
    totalDurationSec: 38,
    lastAttemptErrors: 2,
    solvedCount: 1,
  },
];

export const STARTER_ATTEMPTS: AttemptRecord[] = [
  {
    id: 'att-1',
    questionId: 'q-hilal',
    questionPrompt: 'ما الكلمة التي تطلق على أول ظهور للقمر في بداية الشهر الهجري؟',
    correctAnswer: 'الهلال',
    durationSec: 14,
    errorCount: 0,
    usedHint: false,
    solvedAt: new Date(Date.now() - 3600000 * 18).toISOString(),
  },
  {
    id: 'att-2',
    questionId: 'q-school',
    questionPrompt: 'أين يذهب الطلاب صباحاً لتعلّم القراءة والكتابة والعلوم؟',
    correctAnswer: 'المدرسة',
    durationSec: 11,
    errorCount: 0,
    usedHint: false,
    solvedAt: new Date(Date.now() - 3600000 * 10).toISOString(),
  },
  {
    id: 'att-3',
    questionId: 'q-pillars',
    questionPrompt: 'اذكر جملة من ثلاث كلمات تصف فائدة القراءة.',
    correctAnswer: 'القراءة تنير العقول',
    durationSec: 38,
    errorCount: 2,
    usedHint: false,
    solvedAt: new Date(Date.now() - 3600000 * 4).toISOString(),
  },
];

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getOrCreateDeviceId(): string {
  const existing = localStorage.getItem(KEYS.DEVICE_ID);
  if (existing) return existing;
  const randomPart = Math.random().toString(36).slice(2, 10).toUpperCase();
  const id = `ZM-DEV-${randomPart}`;
  localStorage.setItem(KEYS.DEVICE_ID, id);
  return id;
}

export function loadQuestions(): QuestionItem[] {
  const raw = localStorage.getItem(KEYS.QUESTIONS);
  if (!raw) {
    localStorage.setItem(KEYS.QUESTIONS, JSON.stringify(STARTER_QUESTIONS));
    return STARTER_QUESTIONS;
  }
  return safeParse<QuestionItem[]>(raw, STARTER_QUESTIONS);
}

export function saveQuestions(items: QuestionItem[]): void {
  localStorage.setItem(KEYS.QUESTIONS, JSON.stringify(items));
}

export function loadAttempts(): AttemptRecord[] {
  const raw = localStorage.getItem(KEYS.ATTEMPTS);
  if (!raw) {
    localStorage.setItem(KEYS.ATTEMPTS, JSON.stringify(STARTER_ATTEMPTS));
    return STARTER_ATTEMPTS;
  }
  return safeParse<AttemptRecord[]>(raw, STARTER_ATTEMPTS);
}

export function saveAttempts(items: AttemptRecord[]): void {
  localStorage.setItem(KEYS.ATTEMPTS, JSON.stringify(items));
}

export function loadSettings(): AppSettings {
  const raw = localStorage.getItem(KEYS.SETTINGS);
  if (!raw) return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...safeParse<Partial<AppSettings>>(raw, {}) };
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function loadLocalLicense(): LocalLicense | null {
  const lic = safeParse<LocalLicense | null>(localStorage.getItem(KEYS.LICENSE), null);
  if (!lic) return null;
  if (lic.expiresAt && new Date(lic.expiresAt).getTime() <= Date.now()) {
    return null;
  }
  return lic;
}

export function loadRawLocalLicense(): LocalLicense | null {
  return safeParse<LocalLicense | null>(localStorage.getItem(KEYS.LICENSE), null);
}

export function saveLocalLicense(license: LocalLicense): void {
  localStorage.setItem(KEYS.LICENSE, JSON.stringify(license));
}

export function clearLocalLicense(): void {
  localStorage.removeItem(KEYS.LICENSE);
}

export function isLicenseActive(license: LocalLicense | null): boolean {
  if (!license) return false;
  if (!license.expiresAt) return true;
  return new Date(license.expiresAt).getTime() > Date.now();
}

export async function hashPin(pin: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const actualSalt =
    salt ??
    Array.from(crypto.getRandomValues(new Uint8Array(12)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  const encoder = new TextEncoder();
  const data = encoder.encode(`${actualSalt}:${pin}:zamurrada`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { hash, salt: actualSalt };
}

export async function verifyPin(
  pin: string,
  expectedHash: string,
  salt: string
): Promise<boolean> {
  const { hash } = await hashPin(pin, salt);
  return hash === expectedHash;
}

export function formatDurationArabic(totalSeconds: number | null): string {
  if (totalSeconds === null || totalSeconds < 0) return '—';
  const sec = Math.round(totalSeconds);
  if (sec < 60) return `${sec} ث`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem === 0 ? `${mins} د` : `${mins} د ${rem} ث`;
}

export function formatRemainingArabic(expiresAt: string | null): string {
  if (!expiresAt) return 'مدى الحياة';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'منتهي الصلاحية';
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 24) return `متبقي ${Math.max(1, hours)} ساعة`;
  const days = Math.ceil(diffMs / 86400000);
  return `متبقي ${days} يوم`;
}

export function formatIntervalArabic(value: number, unit: 'minutes' | 'seconds'): string {
  if (unit === 'seconds') return `كل ${value} ثانية`;
  if (value === 1) return 'كل دقيقة واحدة';
  if (value === 2) return 'كل دقيقتين';
  return `كل ${value} دقائق`;
}
