import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname);
const DATA_DIR = path.join(ROOT_DIR, '.data');
const CODES_FILE = path.join(DATA_DIR, 'activation-codes.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin-credential.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const LICENSE_SIGNING_SECRET =
  process.env.LICENSE_SECRET && process.env.LICENSE_SECRET.trim().length > 0
    ? process.env.LICENSE_SECRET.trim()
    : crypto.createHmac('sha256', SESSION_SECRET).update('zamurrada-license').digest('hex');

interface StoredCode {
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

interface StoredAdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

interface SessionRecord {
  token: string;
  expiresAt: number;
}

const activeSessions = new Map<string, SessionRecord>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, data: unknown): void {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

function getClaimedAdmin(): StoredAdminCredential | null {
  return readJsonFile<StoredAdminCredential | null>(ADMIN_FILE, null);
}

function isAdminConfigured(): { mode: 'env' | 'claimed' | 'unconfigured' } {
  if (getEnvAdminPasscode()) return { mode: 'env' };
  if (getClaimedAdmin()) return { mode: 'claimed' };
  return { mode: 'unconfigured' };
}

function verifyAdminPassword(candidate: string): boolean {
  const envPass = getEnvAdminPasscode();
  if (envPass) {
    return safeEqualText(candidate, envPass);
  }
  const claimed = getClaimedAdmin();
  if (!claimed) return false;
  const computed = hashPassword(candidate, claimed.salt).hash;
  return safeEqualText(computed, claimed.hash);
}

function issueSessionToken(): string {
  const randomId = crypto.randomBytes(24).toString('hex');
  const payload = `${randomId}.${Date.now()}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  const token = `${payload}.${sig}`;
  activeSessions.set(token, {
    token,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });
  return token;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يلزم تسجيل دخول المدير أولاً.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const record = activeSessions.get(token);
  if (!record || record.expiresAt <= Date.now()) {
    activeSessions.delete(token);
    res.status(401).json({ error: 'انتهت جلسة المدير، يرجى تسجيل الدخول مجدداً.' });
    return;
  }
  next();
}

function loadCodes(): StoredCode[] {
  return readJsonFile<StoredCode[]>(CODES_FILE, []);
}

function saveCodes(codes: StoredCode[]): void {
  writeJsonFile(CODES_FILE, codes);
}

function generateCodeString(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `ZM-${seg(4)}-${seg(4)}`;
}

function formatDurationLabel(durationHours: number | null): string {
  if (durationHours === null) return 'مدى الحياة';
  if (durationHours < 24) return `${durationHours} ساعة`;
  const days = Math.round(durationHours / 24);
  if (days === 1) return 'يوم واحد';
  if (days === 2) return 'يومان';
  if (days <= 10) return `${days} أيام`;
  return `${days} يوماً`;
}

function computeCodeStatus(item: StoredCode): 'available' | 'active' | 'expired' | 'revoked' {
  if (item.revoked) return 'revoked';
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) return 'expired';
  if (item.activatedAt) return 'active';
  return 'available';
}

function signOfflineLicense(payload: {
  code: string;
  deviceId: string;
  activatedAt: string;
  expiresAt: string | null;
}): string {
  const canonical = `${payload.code}|${payload.deviceId}|${payload.activatedAt}|${payload.expiresAt ?? 'LIFETIME'}`;
  return crypto.createHmac('sha256', LICENSE_SIGNING_SECRET).update(canonical).digest('hex');
}

const INSPECTABLE_PACKAGE_FILES = new Set<string>([
  'android/app/src/main/AndroidManifest.xml',
  'android/app/src/main/java/com/zamurrada/app/ArabicEvaluator.kt',
  'android/app/src/main/java/com/zamurrada/app/OverlayForegroundService.kt',
  'android/app/src/main/java/com/zamurrada/app/MainActivity.kt',
  'android/app/src/main/java/com/zamurrada/app/BootReceiver.kt',
  'android/app/src/main/res/values/strings.xml',
  'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
  'android/app/build.gradle',
  'capacitor.config.ts',
  'capacitor.config.json',
  'scripts/generate-android-icons.sh',
  'scripts/generate-android-icons.py',
  '.github/workflows/build-apk.yml',
  'README.md',
]);

const ZIP_ALLOWED_TOP_LEVEL = new Set<string>([
  'android',
  'src',
  'public',
  'scripts',
  '.github',
  'capacitor.config.ts',
  'capacitor.config.json',
  'index.html',
  'metadata.json',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'server.ts',
  '.env.example',
  'README.md',
]);

function addDirectoryToZip(zip: JSZip, dirPath: string, zipBase: string): void {
  if (!fs.existsSync(dirPath)) return;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.data') {
      continue;
    }
    const fullPath = path.resolve(dirPath, entry.name);
    if (!fullPath.startsWith(ROOT_DIR + path.sep)) continue;
    const targetZipPath = zipBase ? `${zipBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirectoryToZip(zip, fullPath, targetZipPath);
    } else if (entry.isFile()) {
      const content = fs.readFileSync(fullPath);
      zip.file(targetZipPath, content);
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works seamlessly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public activation code verification (Online ONLY at activation time)
  app.post('/api/activation/verify', (req: Request, res: Response) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const deviceId =
      typeof req.body?.deviceId === 'string' && req.body.deviceId.trim().length >= 4
        ? req.body.deviceId.trim().slice(0, 64)
        : '';

    if (!rawCode || !deviceId) {
      res.status(400).json({ error: 'يرجى إدخال كود التفعيل بشكل صحيح.' });
      return;
    }

    const codes = loadCodes();
    const record = codes.find((c) => c.code.toUpperCase() === rawCode);

    if (!record) {
      res.status(404).json({ error: 'كود التفعيل غير موجود. اطلب كوداً صحيحاً من المدير.' });
      return;
    }
    if (record.revoked) {
      res.status(403).json({ error: 'تم إلغاء هذا الكود من قِبل المدير.' });
      return;
    }
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
      res.status(403).json({ error: 'انتهت مدة صلاحية هذا الكود.' });
      return;
    }
    if (record.boundDeviceId && record.boundDeviceId !== deviceId) {
      res.status(403).json({ error: 'هذا الكود مفعّل بالفعل على جهاز آخر.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (!record.activatedAt) {
      record.activatedAt = nowIso;
      record.boundDeviceId = deviceId;
      if (record.durationHours !== null) {
        record.expiresAt = new Date(Date.now() + record.durationHours * 3600 * 1000).toISOString();
      } else {
        record.expiresAt = null;
      }
      saveCodes(codes);
    }

    const signature = signOfflineLicense({
      code: record.code,
      deviceId: record.boundDeviceId ?? deviceId,
      activatedAt: record.activatedAt,
      expiresAt: record.expiresAt,
    });

    res.json({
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
    });
  });

  // Admin auth status
  app.get('/api/admin/status', (req: Request, res: Response) => {
    const config = isAdminConfigured();
    const header = req.headers.authorization;
    let authenticated = false;
    if (header && header.startsWith('Bearer ')) {
      const token = header.slice('Bearer '.length).trim();
      const session = activeSessions.get(token);
      if (session && session.expiresAt > Date.now()) {
        authenticated = true;
      }
    }
    res.json({
      configured: config.mode !== 'unconfigured',
      mode: config.mode,
      authenticated,
    });
  });

  // First-run admin claim/setup (locked once claimed or when ADMIN_PASSCODE env var is set)
  app.post('/api/admin/setup', (req: Request, res: Response) => {
    const config = isAdminConfigured();
    if (config.mode !== 'unconfigured') {
      res.status(409).json({ error: 'تم إعداد كلمة مرور المدير مسبقاً.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 6) {
      res.status(400).json({ error: 'كلمة مرور المدير يجب أن لا تقل عن 6 أحرف أو أرقام.' });
      return;
    }
    const hashed = hashPassword(password);
    const cred: StoredAdminCredential = {
      salt: hashed.salt,
      hash: hashed.hash,
      createdAt: new Date().toISOString(),
    };
    writeJsonFile(ADMIN_FILE, cred);
    const token = issueSessionToken();
    res.status(201).json({ token, mode: 'claimed' });
  });

  // Admin login
  app.post('/api/admin/login', (req: Request, res: Response) => {
    const config = isAdminConfigured();
    if (config.mode === 'unconfigured') {
      res.status(400).json({ error: 'يرجى إعداد كلمة مرور المدير أولاً.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password || !verifyAdminPassword(password)) {
      res.status(401).json({ error: 'كلمة مرور المدير غير صحيحة.' });
      return;
    }
    const token = issueSessionToken();
    res.json({ token });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      activeSessions.delete(header.slice('Bearer '.length).trim());
    }
    res.json({ ok: true });
  });

  // Protected admin codes endpoints
  app.get('/api/admin/codes', requireAdminAuth, (_req: Request, res: Response) => {
    const codes = loadCodes().map((item) => ({
      code: item.code,
      label: item.label,
      durationHours: item.durationHours,
      durationLabel: item.durationLabel,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      activatedAt: item.activatedAt,
      boundDeviceId: item.boundDeviceId,
      status: computeCodeStatus(item),
    }));
    res.json({ codes });
  });

  app.post('/api/admin/codes', requireAdminAuth, (req: Request, res: Response) => {
    const label =
      typeof req.body?.label === 'string' && req.body.label.trim().length > 0
        ? req.body.label.trim().slice(0, 80)
        : 'كود تفعيل زمردة';

    const rawHours = req.body?.durationHours;
    let durationHours: number | null = null;
    if (rawHours !== null && rawHours !== undefined && rawHours !== '') {
      const parsed = Number(rawHours);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 24 * 365 * 10) {
        res.status(400).json({ error: 'مدة الصلاحية غير صالحة.' });
        return;
      }
      durationHours = Math.round(parsed);
    }

    const codes = loadCodes();
    let code = generateCodeString();
    while (codes.some((c) => c.code === code)) {
      code = generateCodeString();
    }

    const item: StoredCode = {
      code,
      label,
      durationHours,
      durationLabel: formatDurationLabel(durationHours),
      createdAt: new Date().toISOString(),
      expiresAt: null,
      activatedAt: null,
      boundDeviceId: null,
      revoked: false,
    };
    codes.unshift(item);
    saveCodes(codes);

    res.status(201).json({
      code: {
        ...item,
        status: computeCodeStatus(item),
      },
    });
  });

  app.delete('/api/admin/codes/:code', requireAdminAuth, (req: Request, res: Response) => {
    const target = String(req.params.code || '').trim().toUpperCase();
    const codes = loadCodes();
    const found = codes.find((c) => c.code.toUpperCase() === target);
    if (!found) {
      res.status(404).json({ error: 'الكود غير موجود.' });
      return;
    }
    found.revoked = true;
    saveCodes(codes);
    res.json({ ok: true });
  });

  // Safe file viewer for the in-app Android Package Explorer
  app.get('/api/package-file', (req: Request, res: Response) => {
    const rel = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (!INSPECTABLE_PACKAGE_FILES.has(rel)) {
      res.status(404).json({ error: 'الملف غير متاح للعرض.' });
      return;
    }
    const resolved = path.resolve(ROOT_DIR, rel);
    if (!resolved.startsWith(ROOT_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'الملف غير موجود.' });
      return;
    }
    const content = fs.readFileSync(resolved, 'utf-8');
    res.json({ path: rel, content });
  });

  // Real downloadable ZIP containing the complete Android/Capacitor/Icon/Web project
  app.get('/api/export-zip', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      for (const entryName of ZIP_ALLOWED_TOP_LEVEL) {
        const fullPath = path.resolve(ROOT_DIR, entryName);
        if (!fullPath.startsWith(ROOT_DIR + path.sep) || !fs.existsSync(fullPath)) continue;
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          addDirectoryToZip(zip, fullPath, entryName);
        } else if (stat.isFile()) {
          zip.file(entryName, fs.readFileSync(fullPath));
        }
      }
      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="zamurrada-android-package.zip"');
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      console.error('Export ZIP error:', err);
      res.status(500).json({ error: 'تعذر تجهيز ملف ZIP للتنزيل.' });
    }
  });

  // Vite dev middleware or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Zamurrada server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
