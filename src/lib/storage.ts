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
  API_BASE_URL: 'zamurrada_api_base_url_v1',
  LOCAL_ADMIN_CRED: 'zamurrada_local_admin_cred_v1',
  LOCAL_CODES: 'zamurrada_local_codes_v1',
};

export interface LocalAdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

export interface LocalStoredCode {
  code: string;
  label: string;
  durationHours: number | null;
  durationLabel: string;
  createdAt: string;
  expiresAt: string | null;
  activatedAt: string | null;
  boundDeviceId: string | null;
  revoked: boolean;
}

export function getApiBaseUrl(): string {
  try {
    return (localStorage.getItem(KEYS.API_BASE_URL) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setApiBaseUrl(url: string): void {
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (!cleaned) {
      localStorage.removeItem(KEYS.API_BASE_URL);
    } else {
      localStorage.setItem(KEYS.API_BASE_URL, cleaned);
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildApiUrl(path: string, customBase?: string): string {
  const base = (customBase !== undefined ? customBase : getApiBaseUrl()).trim().replace(/\/+$/, '');
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function generateSaltHex(bytes = 12): string {
  try {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(bytes);
      globalThis.crypto.getRandomValues(arr);
      return Array.from(arr)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  let out = '';
  for (let i = 0; i < bytes; i++) {
    out += Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0');
  }
  return out;
}

function utf8Bytes(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0xd800 || code >= 0xe000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      i++;
      const next = i < str.length ? str.charCodeAt(i) : 0;
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return out;
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256Hex(input: string): string {
  const bytes = utf8Bytes(input);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) {
    bytes.push(0);
  }
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push(
    (hi >>> 24) & 0xff,
    (hi >>> 16) & 0xff,
    (hi >>> 8) & 0xff,
    hi & 0xff,
    (lo >>> 24) & 0xff,
    (lo >>> 16) & 0xff,
    (lo >>> 8) & 0xff,
    lo & 0xff
  );

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Array<number>(64).fill(0);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const idx = offset + i * 4;
      w[i] =
        ((bytes[idx] << 24) | (bytes[idx + 1] << 16) | (bytes[idx + 2] << 8) | bytes[idx + 3]) >>>
        0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => (n >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

export function loadLocalAdminCredential(): LocalAdminCredential | null {
  try {
    return safeParse<LocalAdminCredential | null>(localStorage.getItem(KEYS.LOCAL_ADMIN_CRED), null);
  } catch {
    return null;
  }
}

export function saveLocalAdminCredential(password: string): LocalAdminCredential {
  const salt = generateSaltHex(12);
  const hash = sha256Hex(`${salt}:${password.trim()}:zamurrada-admin`);
  const cred: LocalAdminCredential = {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  localStorage.setItem(KEYS.LOCAL_ADMIN_CRED, JSON.stringify(cred));
  return cred;
}

export function verifyLocalAdminCredential(password: string): boolean {
  const cred = loadLocalAdminCredential();
  if (!cred) return false;
  const computed = sha256Hex(`${cred.salt}:${password.trim()}:zamurrada-admin`);
  return computed === cred.hash;
}

export function loadLocalCodes(): LocalStoredCode[] {
  try {
    const parsed = safeParse<LocalStoredCode[]>(localStorage.getItem(KEYS.LOCAL_CODES), []);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalCodes(codes: LocalStoredCode[]): void {
  localStorage.setItem(KEYS.LOCAL_CODES, JSON.stringify(codes));
}

export function formatCodeDurationLabel(durationHours: number | null): string {
  if (durationHours === null) return 'مدى الحياة';
  if (durationHours < 24) return `${durationHours} ساعة`;
  const days = Math.round(durationHours / 24);
  if (days === 1) return 'يوم واحد';
  if (days === 2) return 'يومان';
  if (days <= 10) return `${days} أيام`;
  return `${days} يوماً`;
}

export function generateActivationCodeString(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  };
  return `ZM-${seg(4)}-${seg(4)}`;
}

export function computeLocalCodeStatus(
  item: LocalStoredCode
): 'available' | 'active' | 'expired' | 'revoked' {
  if (item.revoked) return 'revoked';
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) return 'expired';
  if (item.activatedAt) return 'active';
  return 'available';
}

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
  const actualSalt = salt ?? generateSaltHex(12);
  const hash = sha256Hex(`${actualSalt}:${pin.trim()}:zamurrada`);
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
