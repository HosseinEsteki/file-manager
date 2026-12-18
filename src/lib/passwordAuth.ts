import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export const SESSION_COOKIE_NAME = 'abrdrive_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;

export interface LocalSessionPayload {
  userId: number;
  uid: string;
  username: string;
  role: string;
  credFp: string;
  exp: number;
}

export function computeCredentialFingerprint(user: {
  username?: string | null;
  passwordHash?: string | null;
}): string {
  const envAdmin = getEnvAdminConfig();
  const isEnvAdmin = Boolean(
    envAdmin && user.username && safeEqualStrings(user.username, envAdmin.username)
  );
  const material =
    isEnvAdmin && envAdmin
      ? `env:${envAdmin.username}:${envAdmin.password}:${user.passwordHash || ''}`
      : `db:${user.username || ''}:${user.passwordHash || ''}`;
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(material)
    .digest('hex')
    .slice(0, 24);
}

export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('نام کاربری معتبر نیست.');
  }
  const normalized = raw.trim().toLowerCase();
  if (!USERNAME_REGEX.test(normalized)) {
    throw new Error(
      'نام کاربری باید بین ۳ تا ۳۲ کاراکتر و شامل حروف انگلیسی، اعداد، نقطه، خط تیره یا زیرخط باشد.'
    );
  }
  return normalized;
}

export function validatePassword(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length < 3 || raw.length > 128) {
    throw new Error('رمز عبور باید حداقل ۳ و حداکثر ۱۲۸ کاراکتر باشد.');
  }
  return raw;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function createSessionToken(data: {
  userId: number;
  uid: string;
  username: string;
  role: string;
  credFp: string;
}): string {
  const payload: LocalSessionPayload = {
    ...data,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `local.${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): LocalSessionPayload | null {
  if (!token.startsWith('local.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [, encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const bufProvided = Buffer.from(providedSig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (
    bufProvided.length !== bufExpected.length ||
    !crypto.timingSafeEqual(bufProvided, bufExpected)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as LocalSessionPayload;
    if (
      !parsed ||
      typeof parsed.userId !== 'number' ||
      typeof parsed.credFp !== 'string' ||
      parsed.credFp.length !== 24 ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function setSessionCookie(
  res: Response,
  token: string,
  persistent = true
): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  if (persistent) {
    parts.push(`Max-Age=${SESSION_TTL_SECONDS}`);
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function isCsrfSafeForCookie(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : req.headers.host) || '';
      const expectedHost = rawHost.split(',')[0].trim().toLowerCase();
      if (expectedHost && originHost === expectedHost) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function getEnvAdminConfig(): { username: string; password: string } | null {
  const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
  if (!envPassword) return null;
  const envUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase() || 'admin';
  return { username: envUsername, password: envPassword };
}
