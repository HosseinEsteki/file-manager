import crypto from 'node:crypto';
import fs from 'node:fs';
import { promises as disk } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createFileRecord, findOrCreateFolderPath, getFileByStorageKey, getItemById, getStorageStats } from '../db/items.ts';

const CHUNK_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_BYTES = 5 * 1024 ** 3;
const EXPIRY_MS = 24 * 60 * 60 * 1000;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INVALID_NAME = /[\\/\u0000-\u001f\u007f]/;

interface PendingUpload {
  ownerId: number;
  storageKey: string;
  size: number;
  name: string;
  mimeType: string;
  parentId: number | null;
  folders: string[];
  completed?: boolean;
}

class UploadError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function validName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 &&
    Boolean(value.trim()) && !['.', '..'].includes(value.trim()) && !INVALID_NAME.test(value);
}

export function createResumableUploads(uploadsDir: string) {
  const router = express.Router();
  const staging = path.join(uploadsDir, '.pending');
  const configuredLimit = Number(process.env.MAX_RESUMABLE_UPLOAD_BYTES);
  const maxBytes = Number.isSafeInteger(configuredLimit) && configuredLimit > 0
    ? configuredLimit : DEFAULT_MAX_BYTES;
  fs.mkdirSync(staging, { recursive: true });
  const partPath = (id: string) => path.join(staging, id + '.part');
  const metaPath = (id: string) => path.join(staging, id + '.json');
  const sessions = new Map<string, PendingUpload>();
  const active = new Set<string>();
  const ownerLocks = new Map<number, Promise<unknown>>();

  for (const entry of fs.readdirSync(staging)) {
    const id = entry.slice(0, -5);
    if (entry.endsWith('.json') && ID_PATTERN.test(id)) {
      try {
        sessions.set(id, JSON.parse(fs.readFileSync(metaPath(id), 'utf8')));
      } catch (error) {
        console.error('Could not load upload session:', error);
      }
    }
  }

  function withOwner<T>(ownerId: number, work: () => Promise<T>): Promise<T> {
    const previous = ownerLocks.get(ownerId) ?? Promise.resolve();
    const operation = previous.catch(() => undefined).then(work);
    ownerLocks.set(ownerId, operation);
    return operation.finally(() => {
      if (ownerLocks.get(ownerId) === operation) ownerLocks.delete(ownerId);
    });
  }

  function reservedBytes(ownerId: number, except?: string) {
    let bytes = 0;
    for (const [id, session] of sessions) {
      if (id !== except && session.ownerId === ownerId && !session.completed) bytes += session.size;
    }
    return bytes;
  }

  async function discard(id: string) {
    await disk.rm(partPath(id), { force: true });
    await disk.rm(metaPath(id), { force: true });
    sessions.delete(id);
  }

  async function markComplete(id: string, session: PendingUpload) {
    const completed = { ...session, completed: true };
    await disk.writeFile(metaPath(id) + '.tmp', JSON.stringify(completed));
    await disk.rename(metaPath(id) + '.tmp', metaPath(id));
    sessions.set(id, completed);
    await disk.rm(partPath(id), { force: true });
  }

  async function expire() {
    for (const [id, session] of sessions) {
      if (active.has(id)) continue;
      active.add(id);
      try {
        if (Date.now() - (await disk.stat(metaPath(id))).mtimeMs < EXPIRY_MS) continue;
        await withOwner(session.ownerId, async () => {
          const finalPath = path.join(uploadsDir, session.storageKey);
          if (!session.completed && fs.existsSync(finalPath) &&
            !await getFileByStorageKey(session.ownerId, session.storageKey)) {
            await disk.rm(finalPath, { force: true });
          }
          await discard(id);
        });
      } catch (error) {
        console.error('Could not expire upload:', error);
      } finally {
        active.delete(id);
      }
    }
  }

  void expire();
  setInterval(() => void expire(), 15 * 60 * 1000).unref();

  type UploadHandler = (req: AuthRequest, res: express.Response, id: string) => Promise<unknown>;
  function handle(work: UploadHandler): express.RequestHandler {
    return async (req: AuthRequest, res) => {
      res.set('Cache-Control', 'no-store');
      const id = String(req.params.id);
      if (!ID_PATTERN.test(id)) return res.status(404).json({ error: 'آپلود پیدا نشد.' });
      if (active.has(id)) return res.status(409).json({ error: 'آپلود در حال پردازش است.' });
      active.add(id);
      try {
        await work(req, res, id);
      } catch (error) {
        if (error instanceof UploadError) {
          res.status(error.status).json({ error: error.message });
        } else {
          console.error('Resumable upload failed:', error);
          res.status(500).json({ error: 'خطا در ذخیره‌سازی آپلود.' });
        }
      } finally {
        active.delete(id);
      }
    };
  }

  function ownedSession(id: string, ownerId: number) {
    const session = sessions.get(id);
    if (!session || session.ownerId !== ownerId) throw new UploadError(404, 'آپلود پیدا نشد.');
    return session;
  }

  async function checkParent(ownerId: number, parentId: number | null) {
    if (parentId === null) return;
    const parent = await getItemById(ownerId, parentId);
    if (!parent || parent.kind !== 'folder' || parent.isTrashed) {
      throw new UploadError(400, 'پوشه مقصد نامعتبر است.');
    }
  }

  router.put('/:id', requireAuth, handle(async (req, res, id) => {
    const user = req.dbUser!;
    const { ownerId, size, name, mimeType, parentId, folders } = req.body ?? {};
    if (ownerId !== user.id) throw new UploadError(403, 'حساب کاربری آپلود تغییر کرده است.');
    if (!Number.isSafeInteger(size) || size < 0 || !validName(name) ||
      !(parentId === null || Number.isSafeInteger(parentId) && parentId > 0) ||
      !Array.isArray(folders) || folders.length > 15 || !folders.every(validName) ||
      typeof mimeType !== 'string' || mimeType.length > 255 || /[^\x20-\x7e]/.test(mimeType)) {
      throw new UploadError(400, 'اطلاعات فایل یا مسیر آپلود نامعتبر است.');
    }
    if (size > maxBytes) {
      throw new UploadError(413, `حداکثر حجم مجاز هر فایل ${new Intl.NumberFormat('fa').format(maxBytes / 1024 ** 2)} مگابایت است.`);
    }
    await withOwner(user.id, async () => {
      let session = sessions.get(id);
      if (session) {
        session = ownedSession(id, user.id);
        if (session.size !== size || session.name !== name || session.mimeType !== mimeType ||
          session.parentId !== parentId || JSON.stringify(session.folders) !== JSON.stringify(folders)) {
          throw new UploadError(422, 'اطلاعات فایل با آپلود قبلی مطابقت ندارد.');
        }
      } else {
        await checkParent(user.id, parentId);
        const stats = await getStorageStats(user.id);
        if (stats.usedBytes + reservedBytes(user.id) + size > Number(user.storageQuotaBytes)) {
          throw new UploadError(413, 'فضای ذخیره‌سازی کافی برای بارگذاری این فایل وجود ندارد.');
        }
        if ([...sessions.values()].filter((entry) => entry.ownerId === user.id && !entry.completed).length >= 64) {
          throw new UploadError(429, 'تعداد آپلودهای ناتمام بیش از حد مجاز است.');
        }
        session = { ownerId: user.id, storageKey: crypto.randomUUID(), size, name, mimeType, parentId, folders };
        await disk.writeFile(partPath(id), '');
        await disk.writeFile(metaPath(id) + '.tmp', JSON.stringify(session));
        await disk.rename(metaPath(id) + '.tmp', metaPath(id));
        sessions.set(id, session);
      }
      if (session.completed) return res.json({ offset: session.size, chunkBytes: CHUNK_BYTES });
      const offset = (await disk.stat(partPath(id))).size;
      const now = new Date();
      await disk.utimes(metaPath(id), now, now);
      res.json({ offset, chunkBytes: CHUNK_BYTES });
    });
  }));

  const rawChunk = express.raw({ type: 'application/octet-stream', limit: CHUNK_BYTES, inflate: false });
  router.patch('/:id', requireAuth, (req: AuthRequest, res, next) => {
    if (sessions.get(String(req.params.id))?.ownerId !== req.dbUser!.id) {
      return res.status(404).json({ error: 'آپلود پیدا نشد.' });
    }
    if (!req.is('application/octet-stream')) {
      return res.status(415).json({ error: 'نوع تکهٔ آپلود نامعتبر است.' });
    }
    rawChunk(req, res, (error?: { status?: number }) => {
      if (error) {
        return res.status(error.status ?? 400).json({ error: 'دریافت تکهٔ آپلود ناموفق بود.' });
      }
      next();
    });
  }, handle(async (req, res, id) => {
    const session = ownedSession(id, req.dbUser!.id);
    if (session.completed) throw new UploadError(409, 'آپلود کامل است.');
    const offsetHeader = req.get('Upload-Offset') ?? '';
    const requestedOffset = /^\d+$/.test(offsetHeader) ? Number(offsetHeader) : -1;
    const offset = (await disk.stat(partPath(id))).size;
    if (requestedOffset !== offset) {
      throw new UploadError(409, 'موقعیت آپلود تغییر کرده است؛ دوباره تلاش کنید.');
    }
    if (!Buffer.isBuffer(req.body) || !req.body.length || offset + req.body.length > session.size) {
      throw new UploadError(400, 'حجم تکهٔ آپلود نامعتبر است.');
    }
    try {
      await disk.appendFile(partPath(id), req.body);
    } catch (error) {
      await disk.truncate(partPath(id), offset);
      throw error;
    }
    const now = new Date();
    await disk.utimes(metaPath(id), now, now);
    res.json({ offset: offset + req.body.length });
  }));

  router.post('/:id/complete', requireAuth, handle(async (req, res, id) => {
    const user = req.dbUser!;
    const session = ownedSession(id, user.id);
    await withOwner(user.id, async () => {
      const finalPath = path.join(uploadsDir, session.storageKey);
      if (session.completed || fs.existsSync(finalPath)) {
        const existing = await getFileByStorageKey(user.id, session.storageKey);
        if (existing) {
          if (!session.completed) await markComplete(id, session);
          return res.json({ items: [existing] });
        }
        if (session.completed) throw new UploadError(410, 'فایل بارگذاری‌شده دیگر وجود ندارد.');
      }
      if ((await disk.stat(partPath(id))).size !== session.size) {
        throw new UploadError(400, 'هنوز همهٔ تکه‌های فایل دریافت نشده‌اند.');
      }
      const stats = await getStorageStats(user.id);
      if (stats.usedBytes + session.size > Number(user.storageQuotaBytes)) {
        throw new UploadError(413, 'فضای ذخیره‌سازی کافی برای بارگذاری این فایل وجود ندارد.');
      }
      await checkParent(user.id, session.parentId);
      const parentId = await findOrCreateFolderPath(user.id, session.parentId, session.folders);
      if (!fs.existsSync(finalPath)) await disk.link(partPath(id), finalPath);
      const record = await createFileRecord(user.id, {
        name: session.name,
        parentId,
        mimeType: session.mimeType || 'application/octet-stream',
        sizeBytes: session.size,
        storageKey: session.storageKey,
      });
      await markComplete(id, session);
      res.status(201).json({ items: [record] });
    });
  }));

  return { router, reservedBytes, withOwner };
}
