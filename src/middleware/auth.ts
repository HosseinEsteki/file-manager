import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  computeCredentialFingerprint,
  isCsrfSafeForCookie,
  parseCookies,
  safeEqualStrings,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../lib/passwordAuth.ts';
import { getOrCreateUser, getUserById } from '../db/users.ts';
import type { UserRecord } from '../db/schema.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: UserRecord;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : null;

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || null;

  const token = bearerToken || cookieToken;
  const authenticatedViaCookie = !bearerToken && Boolean(cookieToken);

  if (!token) {
    return res.status(401).json({ error: 'احراز هویت الزامی است.' });
  }

  // Verify Origin or X-Requested-With on cookie-authenticated state-changing requests
  if (authenticatedViaCookie && !isCsrfSafeForCookie(req)) {
    return res.status(403).json({ error: 'درخواست نامعتبر است.' });
  }

  // Local username/password HMAC-signed session token (from Bearer or HttpOnly cookie)
  if (token.startsWith('local.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'نشست کاربری نامعتبر یا منقضی شده است.' });
    }
    try {
      const dbUser = await getUserById(payload.userId);
      if (!dbUser || dbUser.uid !== payload.uid) {
        return res.status(401).json({ error: 'حساب کاربری یافت نشد.' });
      }
      const expectedFp = computeCredentialFingerprint(dbUser);
      if (!safeEqualStrings(payload.credFp, expectedFp)) {
        return res.status(401).json({ error: 'نشست کاربری منقضی شده است. لطفاً دوباره وارد شوید.' });
      }
      req.dbUser = dbUser;
      return next();
    } catch (error) {
      console.error('Error loading local authenticated user:', error);
      return res.status(500).json({ error: 'خطا در بررسی نشست کاربری.' });
    }
  }

  // Firebase Auth ID token
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decodedToken;
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || `${decodedToken.uid}@user.local`,
      decodedToken.name ?? null,
      decodedToken.picture ?? null
    );
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'نشست کاربری نامعتبر یا منقضی شده است.' });
  }
};
