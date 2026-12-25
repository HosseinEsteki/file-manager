import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createResumableUploads } from './src/lib/resumableUploads.ts';
import {
  claimInitialAdmin,
  createLocalUser,
  getUserByUsername,
  hasClaimedAdmin,
  updateUserCredentials,
  updateUserPassword,
  upsertEnvAdminUser,
} from './src/db/users.ts';
import {
  clearSessionCookie,
  computeCredentialFingerprint,
  createSessionToken,
  getEnvAdminConfig,
  hashPassword,
  isCsrfSafeForCookie,
  normalizeUsername,
  safeEqualStrings,
  setSessionCookie,
  validatePassword,
  verifyPassword,
} from './src/lib/passwordAuth.ts';
import {
  createFileRecord,
  createFolder,
  deleteItemsPermanently,
  emptyTrash,
  findOrCreateFolderPath,
  getAllFolders,
  getFolderBreadcrumbs,
  getItemById,
  getSharedItemByToken,
  getStorageStats,
  listItems,
  moveItems,
  renameItem,
  restoreItems,
  toggleShareItem,
  toggleStarItem,
  trashItems,
  updateTextFileSize,
  type DriveView,
} from './src/db/items.ts';

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per file
const MAX_TEXT_EDIT_BYTES = 2 * 1024 * 1024; // 2 MB for inline text editor
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function serializeUserProfile(user: NonNullable<AuthRequest['dbUser']>) {
  return {
    id: user.id,
    uid: user.uid,
    username: user.username,
    role: user.role,
    email: user.email,
    displayName: user.displayName,
    photoUrl: user.photoUrl,
    storageQuotaBytes: Number(user.storageQuotaBytes),
    authProvider:
      user.passwordHash || user.uid.startsWith('local:') ? 'password' : 'google',
  };
}

function resolveSafeStoragePath(storageKey: string): string {
  if (!UUID_REGEX.test(storageKey)) {
    throw new Error('کلید ذخیره‌سازی نامعتبر است.');
  }
  const resolved = path.resolve(UPLOADS_DIR, storageKey);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('دسترسی به مسیر فایل مجاز نیست.');
  }
  return resolved;
}

function pipeFileStream(
  filePath: string,
  res: express.Response,
  options?: { start: number; end: number }
) {
  const stream = options
    ? fs.createReadStream(filePath, options)
    : fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('File stream error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'خطا در خواندن فایل از سرور.' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
}

function safeUnlinkMany(storageKeys: string[]) {
  for (const key of storageKeys) {
    try {
      const target = resolveSafeStoragePath(key);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch (err) {
      console.error('Failed to remove file from host storage:', key, err);
    }
  }
}

function decodeUploadFilename(rawName: string): string {
  // Multer/Busboy decodes non-ASCII filenames as latin1 by default; convert back to UTF-8 safely
  try {
    const converted = Buffer.from(rawName, 'latin1').toString('utf8');
    if (converted && !converted.includes('\uFFFD')) {
      return converted;
    }
  } catch {
    // Fallback to rawName
  }
  return rawName;
}

const SAFE_INLINE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/x-icon',
]);

const SAFE_INLINE_MEDIA_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
]);

const SAFE_TEXT_PREVIEW_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/css',
  'text/javascript',
  'text/typescript',
  'text/html',
  'text/xml',
  'application/json',
  'application/xml',
  'application/javascript',
  'image/svg+xml',
]);

function resolveSafeFileResponse(
  mimeType: string | null,
  forceDownload: boolean
): { contentType: string; inlineAllowed: boolean; csp: string } {
  const sandboxCsp = "default-src 'none'; sandbox";
  if (forceDownload) {
    return {
      contentType: 'application/octet-stream',
      inlineAllowed: false,
      csp: sandboxCsp,
    };
  }

  const normalized = (mimeType || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (SAFE_INLINE_IMAGE_MIMES.has(normalized)) {
    return { contentType: normalized, inlineAllowed: true, csp: sandboxCsp };
  }
  if (SAFE_INLINE_MEDIA_MIMES.has(normalized)) {
    return { contentType: normalized, inlineAllowed: true, csp: sandboxCsp };
  }
  if (normalized === 'application/pdf') {
    return {
      contentType: 'application/pdf',
      inlineAllowed: true,
      csp: "default-src 'none'; object-src 'self'",
    };
  }
  if (SAFE_TEXT_PREVIEW_MIMES.has(normalized) || normalized.startsWith('text/')) {
    return {
      contentType: 'text/plain; charset=utf-8',
      inlineAllowed: true,
      csp: sandboxCsp,
    };
  }

  // Unlisted MIME types are never rendered inline to prevent active-content XSS
  return {
    contentType: 'application/octet-stream',
    inlineAllowed: false,
    csp: sandboxCsp,
  };
}

function buildContentDisposition(filename: string, inline: boolean): string {
  const safeName = filename.replace(/[\u0000-\u001F\u007F]/g, '').trim() || 'file';
  const mode = inline ? 'inline' : 'attachment';
  const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(safeName);
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function parseNullableInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '' || val === 'null' || val === 'root') {
    return null;
  }
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('شناسه پوشه نامعتبر است.');
  }
  return n;
}

function parseIdArray(val: unknown): number[] {
  if (!Array.isArray(val)) return [];
  const unique = new Set<number>();
  for (const v of val) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0) {
      unique.add(n);
      if (unique.size >= 500) break;
    }
  }
  return Array.from(unique);
}

// Memory-bounded sliding-window rate limiter to protect auth & public share endpoints
class SlidingWindowLimiter {
  private buckets = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(maxHits: number, windowMs: number, maxKeys = 5000) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const hits = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (hits.length === 0) {
      this.buckets.delete(key);
    } else {
      this.buckets.set(key, hits);
    }
    return hits;
  }

  check(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const hits = this.prune(key, now);
    if (hits.length >= this.maxHits) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((hits[0] + this.windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSeconds };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  record(key: string): void {
    const now = Date.now();
    const hits = this.prune(key, now);
    hits.push(now);
    if (!this.buckets.has(key) && this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) this.buckets.delete(oldestKey);
    }
    this.buckets.set(key, hits);
  }

  consume(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const res = this.check(key);
    if (res.allowed) {
      this.record(key);
    }
    return res;
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

function getClientIp(req: express.Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 128);
}

const loginAccountFailLimiter = new SlidingWindowLimiter(10, 15 * 60 * 1000);
const loginIpLimiter = new SlidingWindowLimiter(30, 15 * 60 * 1000);
const authMutationLimiter = new SlidingWindowLimiter(10, 15 * 60 * 1000);
const sharedLinkLimiter = new SlidingWindowLimiter(60, 5 * 60 * 1000);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, crypto.randomUUID());
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 40,
  },
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  const resumableUploads = createResumableUploads(UPLOADS_DIR);
  app.use('/api/files/uploads', resumableUploads.router);
  const withStorageLock = (
    handler: (req: AuthRequest, res: express.Response) => Promise<unknown>
  ): express.RequestHandler => (req: AuthRequest, res, next) => {
    void resumableUploads.withOwner(req.dbUser!.id, () => handler(req, res)).catch(next);
  };

  // Check whether initial admin setup is required (never expose configured admin username)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const envAdmin = getEnvAdminConfig();
      if (envAdmin) {
        return res.json({ needsAdminSetup: false });
      }
      const claimed = await hasClaimedAdmin();
      res.json({ needsAdminSetup: !claimed });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطای بررسی وضعیت ورود';
      res.status(500).json({ error: message });
    }
  });

  // One-time atomic first-run admin setup (locked once claimed or whenever ADMIN_PASSWORD env is set)
  app.post('/api/auth/setup-admin', async (req, res) => {
    try {
      const ipLimit = authMutationLimiter.consume(`setup:${getClientIp(req)}`);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
        });
      }

      const envAdmin = getEnvAdminConfig();
      if (envAdmin) {
        return res
          .status(403)
          .json({ error: 'حساب مدیر از طریق تنظیمات سرور پیکربندی شده است.' });
      }

      const username = normalizeUsername(req.body?.username || 'admin');
      const password = validatePassword(req.body?.password);
      const displayName =
        typeof req.body?.displayName === 'string'
          ? req.body.displayName.trim().slice(0, 80)
          : 'مدیر سیستم';

      const passwordHash = hashPassword(password);
      const adminUser = await claimInitialAdmin(username, passwordHash, displayName);
      const token = createSessionToken({
        userId: adminUser.id,
        uid: adminUser.uid,
        username: adminUser.username || username,
        role: adminUser.role,
        credFp: computeCredentialFingerprint(adminUser),
      });
      const stats = await getStorageStats(adminUser.id);

      setSessionCookie(res, token, true);
      res.status(201).json({
        token,
        user: serializeUserProfile(adminUser),
        stats,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در تنظیم حساب مدیر';
      const status = message.includes('قبلاً تنظیم') ? 409 : 400;
      res.status(status).json({ error: message });
    }
  });

  // Username & password login (sets HttpOnly Secure SameSite=None Partitioned cookie)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const ipLimit = loginIpLimiter.consume(`login-ip:${ip}`);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تلاش‌های ناموفق بیش از حد مجاز بوده است. لطفاً چند دقیقه دیگر دوباره امتحان کنید.',
        });
      }

      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const rememberMe = req.body?.rememberMe !== false;

      if (!rawUsername || !rawPassword) {
        return res.status(400).json({ error: 'نام کاربری و رمز عبور الزامی است.' });
      }

      const accountKey = `login-acct:${ip}:${rawUsername.slice(0, 64)}`;
      const accountLimit = loginAccountFailLimiter.check(accountKey);
      if (!accountLimit.allowed) {
        res.setHeader('Retry-After', String(accountLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'به دلیل تلاش‌های ناموفق متوالی، ورود موقتاً محدود شده است. لطفاً کمی بعد تلاش کنید.',
        });
      }

      // Configured process.env admin credentials always take precedence over claimed fallback hash
      const envAdmin = getEnvAdminConfig();
      if (envAdmin && safeEqualStrings(rawUsername, envAdmin.username)) {
        if (!safeEqualStrings(rawPassword, envAdmin.password)) {
          loginAccountFailLimiter.record(accountKey);
          return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است.' });
        }
        loginAccountFailLimiter.reset(accountKey);
        const adminUser = await upsertEnvAdminUser(envAdmin.username);
        const token = createSessionToken({
          userId: adminUser.id,
          uid: adminUser.uid,
          username: adminUser.username || envAdmin.username,
          role: adminUser.role,
          credFp: computeCredentialFingerprint(adminUser),
        });
        const stats = await getStorageStats(adminUser.id);
        setSessionCookie(res, token, rememberMe);
        return res.json({
          token,
          user: serializeUserProfile(adminUser),
          stats,
        });
      }

      const user = await getUserByUsername(rawUsername);
      if (!user || !verifyPassword(rawPassword, user.passwordHash)) {
        loginAccountFailLimiter.record(accountKey);
        return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است.' });
      }

      loginAccountFailLimiter.reset(accountKey);
      const token = createSessionToken({
        userId: user.id,
        uid: user.uid,
        username: user.username || rawUsername,
        role: user.role,
        credFp: computeCredentialFingerprint(user),
      });
      const stats = await getStorageStats(user.id);

      setSessionCookie(res, token, rememberMe);
      res.json({
        token,
        user: serializeUserProfile(user),
        stats,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در ورود به حساب کاربری';
      res.status(500).json({ error: message });
    }
  });

  // Register new username & password user
  app.post('/api/auth/register', async (req, res) => {
    try {
      const ipLimit = authMutationLimiter.consume(`register:${getClientIp(req)}`);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تعداد درخواست‌های ثبت‌نام بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
        });
      }

      const username = normalizeUsername(req.body?.username);
      const password = validatePassword(req.body?.password);
      const rememberMe = req.body?.rememberMe !== false;
      const displayName =
        typeof req.body?.displayName === 'string'
          ? req.body.displayName.trim().slice(0, 80)
          : username;

      const envAdmin = getEnvAdminConfig();
      if (envAdmin && safeEqualStrings(username, envAdmin.username)) {
        return res.status(400).json({ error: 'این نام کاربری رزرو شده است.' });
      }

      const passwordHash = hashPassword(password);
      const user = await createLocalUser(username, passwordHash, displayName);
      const token = createSessionToken({
        userId: user.id,
        uid: user.uid,
        username: user.username || username,
        role: user.role,
        credFp: computeCredentialFingerprint(user),
      });
      const stats = await getStorageStats(user.id);

      setSessionCookie(res, token, rememberMe);
      res.status(201).json({
        token,
        user: serializeUserProfile(user),
        stats,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در ثبت‌نام';
      res.status(400).json({ error: message });
    }
  });

  // Logout & clear HttpOnly session cookie
  app.post('/api/auth/logout', (req, res) => {
    if (!isCsrfSafeForCookie(req)) {
      return res.status(403).json({ error: 'درخواست نامعتبر است.' });
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Change password for logged-in username/password account and rotate session cookie
  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ipLimit = authMutationLimiter.consume(`chpass:${getClientIp(req)}`);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
        });
      }

      const user = req.dbUser!;
      const envAdmin = getEnvAdminConfig();
      if (envAdmin && user.username && safeEqualStrings(user.username, envAdmin.username)) {
        return res.status(400).json({
          error: 'رمز عبور مدیر از طریق متغیر محیطی ADMIN_PASSWORD مدیریت می‌شود.',
        });
      }

      if (!user.passwordHash) {
        return res.status(400).json({
          error: 'این حساب از طریق گوگل ایجاد شده و رمز عبور محلی ندارد.',
        });
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = validatePassword(req.body?.newPassword);

      if (!verifyPassword(currentPassword, user.passwordHash)) {
        return res.status(401).json({ error: 'رمز عبور فعلی نادرست است.' });
      }

      const newHash = hashPassword(newPassword);
      await updateUserPassword(user.id, newHash);
      const token = createSessionToken({
        userId: user.id,
        uid: user.uid,
        username: user.username || '',
        role: user.role,
        credFp: computeCredentialFingerprint({
          username: user.username,
          passwordHash: newHash,
        }),
      });
      setSessionCookie(res, token, true);
      res.json({ ok: true, token });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در تغییر رمز عبور';
      res.status(400).json({ error: message });
    }
  });

  // Update username and/or password for logged-in password account and rotate session cookie
  app.post('/api/auth/update-credentials', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ipLimit = authMutationLimiter.consume(`upcred:${getClientIp(req)}`);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
        });
      }

      const user = req.dbUser!;
      const envAdmin = getEnvAdminConfig();
      const isEnvAdminAccount = Boolean(
        envAdmin && user.username && safeEqualStrings(user.username, envAdmin.username)
      );

      if (!user.passwordHash && !isEnvAdminAccount) {
        return res.status(400).json({
          error: 'این حساب از طریق گوگل ایجاد شده و رمز عبور محلی ندارد.',
        });
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';

      const matchesDbHash = user.passwordHash
        ? verifyPassword(currentPassword, user.passwordHash)
        : false;
      const matchesEnvPass =
        isEnvAdminAccount && envAdmin
          ? safeEqualStrings(currentPassword, envAdmin.password)
          : false;

      if (!matchesDbHash && !matchesEnvPass) {
        return res.status(401).json({ error: 'رمز عبور فعلی نادرست است.' });
      }

      const rawNewUsername =
        typeof req.body?.newUsername === 'string' ? req.body.newUsername.trim() : '';
      const rawNewPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      const newUsername = rawNewUsername ? normalizeUsername(rawNewUsername) : undefined;
      const newPasswordHash = rawNewPassword
        ? hashPassword(validatePassword(rawNewPassword))
        : undefined;

      if (!newUsername && !newPasswordHash) {
        return res.status(400).json({
          error: 'لطفاً نام کاربری جدید یا رمز عبور جدید را وارد کنید.',
        });
      }

      if (
        newUsername &&
        !isEnvAdminAccount &&
        envAdmin &&
        safeEqualStrings(newUsername, envAdmin.username)
      ) {
        return res.status(400).json({ error: 'این نام کاربری رزرو شده است.' });
      }

      const updatedUser = await updateUserCredentials(user.id, {
        newUsername,
        newPasswordHash,
      });

      const token = createSessionToken({
        userId: updatedUser.id,
        uid: updatedUser.uid,
        username: updatedUser.username || '',
        role: updatedUser.role,
        credFp: computeCredentialFingerprint(updatedUser),
      });
      setSessionCookie(res, token, true);

      res.json({
        token,
        user: serializeUserProfile(updatedUser),
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'خطا در تغییر اطلاعات ورود';
      res.status(400).json({ error: message });
    }
  });

  // Current user + storage quota summary
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const stats = await getStorageStats(user.id);
      res.json({
        user: serializeUserProfile(user),
        stats,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطای داخلی سرور';
      res.status(500).json({ error: message });
    }
  });

  // List files & folders
  app.get('/api/items', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const rawView = String(req.query.view || 'drive');
      const allowedViews: DriveView[] = ['drive', 'recent', 'starred', 'trash'];
      const view: DriveView = allowedViews.includes(rawView as DriveView)
        ? (rawView as DriveView)
        : 'drive';

      const parentId = parseNullableInt(req.query.parentId);
      const search = typeof req.query.search === 'string' ? req.query.search : '';

      const [records, breadcrumbs, stats] = await Promise.all([
        listItems(user.id, { view, parentId, search }),
        view === 'drive' && !search.trim()
          ? getFolderBreadcrumbs(user.id, parentId)
          : Promise.resolve([]),
        getStorageStats(user.id),
      ]);

      res.json({
        items: records,
        breadcrumbs,
        stats,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در بارگذاری فایل‌ها';
      res.status(400).json({ error: message });
    }
  });

  // List all non-trashed folders for Move dialog & folder navigation
  app.get('/api/folders/tree', requireAuth, async (req: AuthRequest, res) => {
    try {
      const folders = await getAllFolders(req.dbUser!.id);
      res.json({ folders });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در دریافت پوشه‌ها';
      res.status(500).json({ error: message });
    }
  });

  // Create new folder
  app.post('/api/folders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const parentId = parseNullableInt(req.body?.parentId);

      const folder = await createFolder(user.id, name, parentId);
      res.status(201).json({ item: folder });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در ایجاد پوشه';
      res.status(400).json({ error: message });
    }
  });

  // Create new text/code/markdown file directly in Drive
  app.post('/api/files/create-text', requireAuth, withStorageLock(async (req, res) => {
    try {
      const user = req.dbUser!;
      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const parentId = parseNullableInt(req.body?.parentId);

      if (!rawName) {
        return res.status(400).json({ error: 'نام فایل الزامی است.' });
      }

      const buf = Buffer.from(content, 'utf8');
      if (buf.byteLength > MAX_TEXT_EDIT_BYTES) {
        return res.status(400).json({ error: 'حجم فایل متنی بیش از حد مجاز است.' });
      }

      const stats = await getStorageStats(user.id);
      if (stats.usedBytes + resumableUploads.reservedBytes(user.id) + buf.byteLength > Number(user.storageQuotaBytes)) {
        return res.status(400).json({ error: 'فضای ذخیره‌سازی شما پر شده است.' });
      }

      const storageKey = crypto.randomUUID();
      const targetPath = resolveSafeStoragePath(storageKey);
      fs.writeFileSync(targetPath, buf);

      const ext = rawName.split('.').pop()?.toLowerCase() || '';
      const mimeMap: Record<string, string> = {
        md: 'text/markdown',
        json: 'application/json',
        csv: 'text/csv',
        js: 'text/javascript',
        ts: 'text/typescript',
        css: 'text/css',
        html: 'text/html',
        sql: 'text/plain',
      };
      const mimeType = mimeMap[ext] || 'text/plain';

      try {
        const created = await createFileRecord(user.id, {
          name: rawName,
          parentId,
          mimeType,
          sizeBytes: buf.byteLength,
          storageKey,
        });
        res.status(201).json({ item: created });
      } catch (dbErr) {
        safeUnlinkMany([storageKey]);
        throw dbErr;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در ایجاد فایل متنی';
      res.status(400).json({ error: message });
    }
  }));

  // Upload files (supports multi-file drag-and-drop & nested folder uploads via relativePaths)
  app.post(
    '/api/files/upload',
    requireAuth,
    (req, res, next) => {
      upload.array('files', 40)(req, res, (err) => {
        if (err) {
          if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            return res
              .status(400)
              .json({ error: 'حداکثر حجم مجاز برای هر فایل ۵۰ مگابایت است.' });
          }
          return res.status(400).json({ error: 'خطا در دریافت فایل‌های ارسالی.' });
        }
        next();
      });
    },
    withStorageLock(async (req, res) => {
      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      if (uploadedFiles.length === 0) {
        return res.status(400).json({ error: 'هیچ فایلی برای بارگذاری انتخاب نشده است.' });
      }

      try {
        const user = req.dbUser!;
        const baseParentId = parseNullableInt(req.body?.parentId);

        let relativePaths: string[] = [];
        if (typeof req.body?.relativePaths === 'string') {
          try {
            const parsed = JSON.parse(req.body.relativePaths);
            if (Array.isArray(parsed)) {
              relativePaths = parsed.map((p) => String(p || ''));
            }
          } catch {
            relativePaths = [];
          }
        }

        const incomingTotal = uploadedFiles.reduce((acc, f) => acc + f.size, 0);
        const stats = await getStorageStats(user.id);
        if (stats.usedBytes + resumableUploads.reservedBytes(user.id) + incomingTotal > Number(user.storageQuotaBytes)) {
          safeUnlinkMany(uploadedFiles.map((f) => f.filename));
          return res
            .status(400)
            .json({ error: 'فضای ذخیره‌سازی کافی برای بارگذاری این فایل‌ها وجود ندارد.' });
        }

        const createdItems = [];
        for (let i = 0; i < uploadedFiles.length; i++) {
          const file = uploadedFiles[i];
          const decodedName = decodeUploadFilename(file.originalname);
          let targetParentId = baseParentId;

          const relPath = relativePaths[i];
          if (relPath && relPath.includes('/')) {
            const parts = relPath.split('/').filter(Boolean);
            if (parts.length > 1) {
              const folderSegments = parts.slice(0, -1);
              targetParentId = await findOrCreateFolderPath(
                user.id,
                baseParentId,
                folderSegments
              );
            }
          }

          const record = await createFileRecord(user.id, {
            name: decodedName,
            parentId: targetParentId,
            mimeType: file.mimetype || 'application/octet-stream',
            sizeBytes: file.size,
            storageKey: file.filename,
          });
          createdItems.push(record);
        }

        res.status(201).json({ items: createdItems });
      } catch (error: unknown) {
        safeUnlinkMany(uploadedFiles.map((f) => f.filename));
        const message = error instanceof Error ? error.message : 'خطا در ذخیره فایل‌ها';
        res.status(400).json({ error: message });
      }
    })
  );

  // Update item (rename, star, share)
  app.patch('/api/items/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'شناسه نامعتبر است.' });
      }

      let updated = await getItemById(user.id, id);
      if (!updated) {
        return res.status(404).json({ error: 'فایل یا پوشه یافت نشد.' });
      }

      if (typeof req.body?.name === 'string') {
        updated = await renameItem(user.id, id, req.body.name);
      }
      if (typeof req.body?.isStarred === 'boolean') {
        updated = await toggleStarItem(user.id, id, req.body.isStarred);
      }
      if (typeof req.body?.isShared === 'boolean') {
        updated = await toggleShareItem(user.id, id, req.body.isShared);
      }

      res.json({ item: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در ویرایش اطلاعات';
      res.status(400).json({ error: message });
    }
  });

  // Move items (supports drag-and-drop & Move dialog)
  app.post('/api/items/move', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const ids = parseIdArray(req.body?.ids);
      const targetParentId = parseNullableInt(req.body?.targetParentId);

      if (ids.length === 0) {
        return res.status(400).json({ error: 'هیچ موردی برای جابه‌جایی انتخاب نشده است.' });
      }

      const moved = await moveItems(user.id, ids, targetParentId);
      res.json({ items: moved });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در جابه‌جایی';
      res.status(400).json({ error: message });
    }
  });

  // Move items to trash
  app.post('/api/items/trash', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ids = parseIdArray(req.body?.ids);
      if (ids.length === 0) {
        return res.status(400).json({ error: 'هیچ موردی انتخاب نشده است.' });
      }
      const count = await trashItems(req.dbUser!.id, ids);
      res.json({ count });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در حذف موقت';
      res.status(400).json({ error: message });
    }
  });

  // Restore items from trash
  app.post('/api/items/restore', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ids = parseIdArray(req.body?.ids);
      if (ids.length === 0) {
        return res.status(400).json({ error: 'هیچ موردی انتخاب نشده است.' });
      }
      const count = await restoreItems(req.dbUser!.id, ids);
      res.json({ count });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در بازیابی';
      res.status(400).json({ error: message });
    }
  });

  // Permanently delete items and unlink files on host
  app.post('/api/items/delete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ids = parseIdArray(req.body?.ids);
      if (ids.length === 0) {
        return res.status(400).json({ error: 'هیچ موردی انتخاب نشده است.' });
      }
      const storageKeys = await deleteItemsPermanently(req.dbUser!.id, ids);
      safeUnlinkMany(storageKeys);
      res.json({ deletedCount: ids.length });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در حذف دائمی';
      res.status(400).json({ error: message });
    }
  });

  // Empty trash completely
  app.delete('/api/trash', requireAuth, async (req: AuthRequest, res) => {
    try {
      const storageKeys = await emptyTrash(req.dbUser!.id);
      safeUnlinkMany(storageKeys);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در خالی کردن سطل زباله';
      res.status(500).json({ error: message });
    }
  });

  // Stream file content for authenticated preview or download
  app.get('/api/files/:id/content', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'شناسه فایل نامعتبر است.' });
      }

      const item = await getItemById(user.id, id);
      if (!item || item.kind !== 'file' || !item.storageKey) {
        return res.status(404).json({ error: 'فایل یافت نشد.' });
      }

      const filePath = resolveSafeStoragePath(item.storageKey);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'محتوای فایل روی سرور یافت نشد.' });
      }

      const stat = fs.statSync(filePath);
      const isDownload = req.query.download === '1';
      const safeResp = resolveSafeFileResponse(item.mimeType, isDownload);

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', safeResp.csp);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', safeResp.contentType);
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition(item.name, safeResp.inlineAllowed)
      );
      res.setHeader('Accept-Ranges', 'bytes');

      const range = req.headers.range;
      if (range && !isDownload) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = parseInt(match[1], 10);
          const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
          if (start >= stat.size || end >= stat.size || start > end) {
            return res.status(416).end();
          }
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
          res.setHeader('Content-Length', end - start + 1);
          pipeFileStream(filePath, res, { start, end });
          return;
        }
      }

      res.setHeader('Content-Length', stat.size);
      pipeFileStream(filePath, res);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در خواندن فایل';
      res.status(500).json({ error: message });
    }
  });

  // Save inline text file edits
  app.put('/api/files/:id/text', requireAuth, withStorageLock(async (req, res) => {
    try {
      const user = req.dbUser!;
      const id = Number(req.params.id);
      const content = typeof req.body?.content === 'string' ? req.body.content : null;

      if (!Number.isInteger(id) || id <= 0 || content === null) {
        return res.status(400).json({ error: 'درخواست نامعتبر است.' });
      }

      const item = await getItemById(user.id, id);
      if (!item || item.kind !== 'file' || !item.storageKey || item.isTrashed) {
        return res.status(404).json({ error: 'فایل یافت نشد.' });
      }

      const buf = Buffer.from(content, 'utf8');
      if (buf.byteLength > MAX_TEXT_EDIT_BYTES) {
        return res.status(400).json({ error: 'حجم متن بیش از ۲ مگابایت است.' });
      }

      const sizeDelta = buf.byteLength - Number(item.sizeBytes || 0);
      if (sizeDelta > 0) {
        const stats = await getStorageStats(user.id);
        if (stats.usedBytes + resumableUploads.reservedBytes(user.id) + sizeDelta > Number(user.storageQuotaBytes)) {
          return res.status(400).json({ error: 'فضای ذخیره‌سازی شما پر شده است.' });
        }
      }

      const filePath = resolveSafeStoragePath(item.storageKey);
      fs.writeFileSync(filePath, buf);

      const updated = await updateTextFileSize(user.id, id, buf.byteLength);
      res.json({ item: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در ذخیره فایل';
      res.status(500).json({ error: message });
    }
  }));

  // Public shared file metadata (no owner PII)
  app.get('/api/shared/:token', async (req, res) => {
    try {
      const limit = sharedLinkLimiter.consume(`shared:${getClientIp(req)}`);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
        });
      }

      const token = String(req.params.token || '').trim();
      if (!token || token.length > 100) {
        return res.status(404).json({ error: 'لینک اشتراک‌گذاری نامعتبر است.' });
      }
      const item = await getSharedItemByToken(token);
      if (!item) {
        return res.status(404).json({ error: 'فایل اشتراکی یافت نشد یا لغو شده است.' });
      }
      res.json({
        file: {
          name: item.name,
          mimeType: item.mimeType,
          sizeBytes: Number(item.sizeBytes),
          updatedAt: item.updatedAt,
        },
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در دریافت فایل';
      res.status(500).json({ error: message });
    }
  });

  // Public shared file download/preview
  app.get('/api/shared/:token/download', async (req, res) => {
    try {
      const limit = sharedLinkLimiter.consume(`shared:${getClientIp(req)}`);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSeconds));
        return res.status(429).json({
          error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
        });
      }

      const token = String(req.params.token || '').trim();
      if (!token || token.length > 100) {
        return res.status(404).json({ error: 'لینک اشتراک‌گذاری نامعتبر است.' });
      }
      const item = await getSharedItemByToken(token);
      if (!item || !item.storageKey) {
        return res.status(404).json({ error: 'فایل یافت نشد.' });
      }

      const filePath = resolveSafeStoragePath(item.storageKey);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'فایل روی هاست یافت نشد.' });
      }

      const wantsInline = req.query.inline === '1';
      const safeResp = resolveSafeFileResponse(item.mimeType, !wantsInline);

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', safeResp.csp);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.setHeader('Content-Type', safeResp.contentType);
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition(item.name, safeResp.inlineAllowed)
      );
      pipeFileStream(filePath, res);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'خطا در دانلود فایل';
      res.status(500).json({ error: message });
    }
  });

  // Return JSON 404 for unknown API routes before falling through to SPA
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'مسیر API یافت نشد.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AbrDrive server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
