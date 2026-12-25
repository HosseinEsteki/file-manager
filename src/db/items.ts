import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, like, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { items, type ItemRecord } from './schema.ts';

export type DriveView = 'drive' | 'recent' | 'starred' | 'trash';

export interface BreadcrumbItem {
  id: number;
  name: string;
}

export interface StorageStats {
  usedBytes: number;
  trashedBytes: number;
  totalFiles: number;
  totalFolders: number;
  byCategory: {
    images: number;
    documents: number;
    media: number;
    code: number;
    other: number;
  };
}

function sanitizeName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/]/g, '-')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('نام فایل یا پوشه نامعتبر است.');
  }
  return cleaned.slice(0, 255);
}

export async function getItemById(
  ownerId: number,
  id: number
): Promise<ItemRecord | undefined> {
  try {
    const rows = await db
      .select()
      .from(items)
      .where(and(eq(items.ownerId, ownerId), eq(items.id, id)))
      .limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to get item by id:', error);
    throw new Error('خطا در دریافت اطلاعات فایل یا پوشه.', { cause: error });
  }
}

export async function getFileByStorageKey(ownerId: number, storageKey: string) {
  const [record] = await db.select().from(items)
    .where(and(eq(items.ownerId, ownerId), eq(items.storageKey, storageKey))).limit(1);
  return record;
}

export async function listItems(
  ownerId: number,
  options: {
    view: DriveView;
    parentId?: number | null;
    search?: string;
  }
): Promise<ItemRecord[]> {
  try {
    const { view, parentId = null, search } = options;
    const trimmedSearch = (search?.trim() || '').slice(0, 200);

    if (trimmedSearch) {
      const isTrashSearch = view === 'trash';
      const escapedSearch = trimmedSearch.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      return await db
        .select()
        .from(items)
        .where(
          and(
            eq(items.ownerId, ownerId),
            eq(items.isTrashed, isTrashSearch),
            like(sql`LOWER(${items.name})`, `%${escapedSearch.toLowerCase()}%`)
          )
        )
        .orderBy(asc(items.kind), desc(items.updatedAt))
        .limit(200);
    }

    if (view === 'recent') {
      return await db
        .select()
        .from(items)
        .where(
          and(
            eq(items.ownerId, ownerId),
            eq(items.isTrashed, false),
            eq(items.kind, 'file')
          )
        )
        .orderBy(desc(items.updatedAt))
        .limit(50);
    }

    if (view === 'starred') {
      return await db
        .select()
        .from(items)
        .where(
          and(
            eq(items.ownerId, ownerId),
            eq(items.isTrashed, false),
            eq(items.isStarred, true)
          )
        )
        .orderBy(desc(items.updatedAt));
    }

    if (view === 'trash') {
      const allTrashed = await db
        .select()
        .from(items)
        .where(and(eq(items.ownerId, ownerId), eq(items.isTrashed, true)))
        .orderBy(desc(items.trashedAt), desc(items.updatedAt));

      const trashedIds = new Set(allTrashed.map((i) => i.id));
      // Show top-level trashed items (items whose parent is not also trashed)
      return allTrashed.filter(
        (item) => item.parentId === null || !trashedIds.has(item.parentId)
      );
    }

    // Default: 'drive' view inside a specific parentId (or root)
    const parentCond =
      parentId === null ? isNull(items.parentId) : eq(items.parentId, parentId);

    return await db
      .select()
      .from(items)
      .where(
        and(eq(items.ownerId, ownerId), eq(items.isTrashed, false), parentCond)
      )
      .orderBy(desc(items.updatedAt));
  } catch (error) {
    console.error('Failed to list items:', error);
    throw new Error('خطا در بارگذاری فهرست فایل‌ها.', { cause: error });
  }
}

export async function getFolderBreadcrumbs(
  ownerId: number,
  folderId: number | null
): Promise<BreadcrumbItem[]> {
  if (folderId === null) return [];
  try {
    const folders = await db
      .select({
        id: items.id,
        name: items.name,
        parentId: items.parentId,
      })
      .from(items)
      .where(
        and(
          eq(items.ownerId, ownerId),
          eq(items.kind, 'folder'),
          eq(items.isTrashed, false)
        )
      );

    const folderMap = new Map(folders.map((f) => [f.id, f]));
    const chain: BreadcrumbItem[] = [];
    const visited = new Set<number>();
    let currentId: number | null = folderId;

    while (currentId !== null && !visited.has(currentId) && chain.length < 30) {
      visited.add(currentId);
      const node = folderMap.get(currentId);
      if (!node) break;
      chain.unshift({ id: node.id, name: node.name });
      currentId = node.parentId;
    }

    return chain;
  } catch (error) {
    console.error('Failed to compute breadcrumbs:', error);
    throw new Error('خطا در دریافت مسیر پوشه.', { cause: error });
  }
}

export async function getAllFolders(ownerId: number): Promise<ItemRecord[]> {
  try {
    return await db
      .select()
      .from(items)
      .where(
        and(
          eq(items.ownerId, ownerId),
          eq(items.kind, 'folder'),
          eq(items.isTrashed, false)
        )
      )
      .orderBy(asc(items.name));
  } catch (error) {
    console.error('Failed to list all folders:', error);
    throw new Error('خطا در دریافت ساختار پوشه‌ها.', { cause: error });
  }
}

async function ensureUniqueName(
  ownerId: number,
  parentId: number | null,
  desiredName: string,
  kind: 'file' | 'folder',
  excludeId?: number
): Promise<string> {
  const parentCond =
    parentId === null ? isNull(items.parentId) : eq(items.parentId, parentId);

  const siblings = await db
    .select({ id: items.id, name: items.name })
    .from(items)
    .where(
      and(
        eq(items.ownerId, ownerId),
        eq(items.isTrashed, false),
        parentCond
      )
    );

  const existingNames = new Set(
    siblings
      .filter((s) => (excludeId ? s.id !== excludeId : true))
      .map((s) => s.name.toLowerCase())
  );

  if (!existingNames.has(desiredName.toLowerCase())) {
    return desiredName;
  }

  let base = desiredName;
  let ext = '';
  if (kind === 'file') {
    const dotIndex = desiredName.lastIndexOf('.');
    if (dotIndex > 0) {
      base = desiredName.slice(0, dotIndex);
      ext = desiredName.slice(dotIndex);
    }
  }

  let counter = 1;
  while (counter < 1000) {
    const candidate = `${base} (${counter})${ext}`;
    if (!existingNames.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter++;
  }
  return `${base}-${Date.now()}${ext}`;
}

export async function createFolder(
  ownerId: number,
  rawName: string,
  parentId: number | null = null
): Promise<ItemRecord> {
  const name = sanitizeName(rawName);
  try {
    if (parentId !== null) {
      const parent = await getItemById(ownerId, parentId);
      if (!parent || parent.kind !== 'folder' || parent.isTrashed) {
        throw new Error('پوشه والد یافت نشد.');
      }
    }

    const uniqueName = await ensureUniqueName(ownerId, parentId, name, 'folder');
    const [created] = await db
      .insert(items)
      .values({
        ownerId,
        parentId,
        name: uniqueName,
        kind: 'folder',
        mimeType: null,
        sizeBytes: 0,
        storageKey: null,
      })
      .$returningId();

    const item = await getItemById(ownerId, created.id);
    if (!item) throw new Error('Item not found after insert.');
    return item;
  } catch (error) {
    if (error instanceof Error && error.message.includes('پوشه')) {
      throw error;
    }
    console.error('Failed to create folder:', error);
    throw new Error('خطا در ایجاد پوشه جدید.', { cause: error });
  }
}

export async function findOrCreateFolderPath(
  ownerId: number,
  rootParentId: number | null,
  segments: string[]
): Promise<number | null> {
  if (segments.length > 15) {
    throw new Error('عمق پوشه‌های تو در تو بیش از حد مجاز (۱۵ سطح) است.');
  }
  let currentParentId = rootParentId;
  for (const rawSeg of segments) {
    const seg = rawSeg.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!seg || seg === '.' || seg === '..') continue;

    const parentCond =
      currentParentId === null
        ? isNull(items.parentId)
        : eq(items.parentId, currentParentId);

    const existing = await db
      .select()
      .from(items)
      .where(
        and(
          eq(items.ownerId, ownerId),
          eq(items.kind, 'folder'),
          eq(items.isTrashed, false),
          parentCond,
          eq(items.name, seg)
        )
      )
      .limit(1);

    if (existing[0]) {
      currentParentId = existing[0].id;
    } else {
      const created = await createFolder(ownerId, seg, currentParentId);
      currentParentId = created.id;
    }
  }
  return currentParentId;
}

export async function createFileRecord(
  ownerId: number,
  data: {
    name: string;
    parentId: number | null;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
  }
): Promise<ItemRecord> {
  const safeName = sanitizeName(data.name);
  try {
    if (data.parentId !== null) {
      const parent = await getItemById(ownerId, data.parentId);
      if (!parent || parent.kind !== 'folder' || parent.isTrashed) {
        throw new Error('پوشه مقصد نامعتبر است.');
      }
    }

    const uniqueName = await ensureUniqueName(
      ownerId,
      data.parentId,
      safeName,
      'file'
    );

    const [created] = await db
      .insert(items)
      .values({
        ownerId,
        parentId: data.parentId,
        name: uniqueName,
        kind: 'file',
        mimeType: data.mimeType || 'application/octet-stream',
        sizeBytes: data.sizeBytes,
        storageKey: data.storageKey,
      })
      .$returningId();

    const item = await getItemById(ownerId, created.id);
    if (!item) throw new Error('Item not found after insert.');
    return item;
  } catch (error) {
    if (error instanceof Error && error.message.includes('پوشه')) {
      throw error;
    }
    console.error('Failed to insert file record:', error);
    throw new Error('خطا در ثبت اطلاعات فایل در پایگاه داده.', { cause: error });
  }
}

export async function renameItem(
  ownerId: number,
  id: number,
  rawName: string
): Promise<ItemRecord> {
  const safeName = sanitizeName(rawName);
  try {
    const existing = await getItemById(ownerId, id);
    if (!existing) {
      throw new Error('مورد انتخاب‌شده یافت نشد.');
    }

    const uniqueName = await ensureUniqueName(
      ownerId,
      existing.parentId,
      safeName,
      existing.kind === 'folder' ? 'folder' : 'file',
      id
    );

    await db
      .update(items)
      .set({
        name: uniqueName,
        updatedAt: new Date(),
      })
      .where(and(eq(items.ownerId, ownerId), eq(items.id, id)));

    const updated = await getItemById(ownerId, id);
    if (!updated) throw new Error('مورد انتخاب‌شده یافت نشد.');
    return updated;
  } catch (error) {
    if (error instanceof Error && error.message.includes('یافت نشد')) {
      throw error;
    }
    console.error('Failed to rename item:', error);
    throw new Error('خطا در تغییر نام.', { cause: error });
  }
}

export async function toggleStarItem(
  ownerId: number,
  id: number,
  isStarred: boolean
): Promise<ItemRecord> {
  try {
    await db
      .update(items)
      .set({
        isStarred,
        updatedAt: new Date(),
      })
      .where(and(eq(items.ownerId, ownerId), eq(items.id, id)));

    const updated = await getItemById(ownerId, id);
    if (!updated) {
      throw new Error('مورد انتخاب‌شده یافت نشد.');
    }
    return updated;
  } catch (error) {
    if (error instanceof Error && error.message.includes('یافت نشد')) {
      throw error;
    }
    console.error('Failed to update star status:', error);
    throw new Error('خطا در تغییر وضعیت ستاره‌دار.', { cause: error });
  }
}

export async function toggleShareItem(
  ownerId: number,
  id: number,
  isShared: boolean
): Promise<ItemRecord> {
  try {
    const existing = await getItemById(ownerId, id);
    if (!existing || existing.kind !== 'file' || existing.isTrashed) {
      throw new Error('فقط فایل‌های فعال قابل اشتراک‌گذاری هستند.');
    }

    const token =
      isShared && !existing.shareToken
        ? crypto.randomBytes(24).toString('base64url')
        : existing.shareToken;

    await db
      .update(items)
      .set({
        isShared,
        shareToken: token,
        updatedAt: new Date(),
      })
      .where(and(eq(items.ownerId, ownerId), eq(items.id, id)));

    const updated = await getItemById(ownerId, id);
    if (!updated) throw new Error('مورد انتخاب‌شده یافت نشد.');
    return updated;
  } catch (error) {
    if (error instanceof Error && error.message.includes('اشتراک')) {
      throw error;
    }
    console.error('Failed to toggle share:', error);
    throw new Error('خطا در تنظیم لینک اشتراک‌گذاری.', { cause: error });
  }
}

export async function getSharedItemByToken(
  token: string
): Promise<ItemRecord | undefined> {
  try {
    const rows = await db
      .select()
      .from(items)
      .where(
        and(
          sql`BINARY ${items.shareToken} = BINARY ${token}`,
          eq(items.isShared, true),
          eq(items.isTrashed, false),
          eq(items.kind, 'file')
        )
      )
      .limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to query shared item:', error);
    throw new Error('خطا در دریافت فایل اشتراکی.', { cause: error });
  }
}

async function collectDescendantIds(
  ownerId: number,
  rootIds: number[]
): Promise<number[]> {
  const allUserItems = await db
    .select({ id: items.id, parentId: items.parentId })
    .from(items)
    .where(eq(items.ownerId, ownerId));

  const childrenMap = new Map<number, number[]>();
  for (const item of allUserItems) {
    if (item.parentId !== null) {
      const list = childrenMap.get(item.parentId) || [];
      list.push(item.id);
      childrenMap.set(item.parentId, list);
    }
  }

  const visited = new Set<number>();
  const queue = [...rootIds];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    const children = childrenMap.get(current) || [];
    for (const childId of children) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }
  }

  return Array.from(visited);
}

export async function moveItems(
  ownerId: number,
  itemIds: number[],
  targetParentId: number | null
): Promise<ItemRecord[]> {
  if (itemIds.length === 0) return [];
  try {
    if (targetParentId !== null) {
      const targetFolder = await getItemById(ownerId, targetParentId);
      if (
        !targetFolder ||
        targetFolder.kind !== 'folder' ||
        targetFolder.isTrashed
      ) {
        throw new Error('پوشه مقصد یافت نشد یا نامعتبر است.');
      }

      // Cycle detection: ensure targetParentId is not in itemIds or any descendant of itemIds
      const descendants = await collectDescendantIds(ownerId, itemIds);
      if (descendants.includes(targetParentId)) {
        throw new Error('امکان انتقال یک پوشه به داخل خودش یا زیرپوشه‌های آن وجود ندارد.');
      }
    }

    await db
      .update(items)
      .set({
        parentId: targetParentId,
        updatedAt: new Date(),
      })
      .where(and(eq(items.ownerId, ownerId), inArray(items.id, itemIds)));

    return await db.select().from(items)
      .where(and(eq(items.ownerId, ownerId), inArray(items.id, itemIds)));
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('مقصد') || error.message.includes('زیرپوشه'))
    ) {
      throw error;
    }
    console.error('Failed to move items:', error);
    throw new Error('خطا در جابه‌جایی فایل‌ها.', { cause: error });
  }
}

export async function trashItems(
  ownerId: number,
  itemIds: number[]
): Promise<number> {
  if (itemIds.length === 0) return 0;
  try {
    const allIds = await collectDescendantIds(ownerId, itemIds);
    const now = new Date();
    const [result] = await db
      .update(items)
      .set({
        isTrashed: true,
        trashedAt: now,
        isShared: false,
        updatedAt: now,
      })
      .where(and(eq(items.ownerId, ownerId), inArray(items.id, allIds)));

    return result.affectedRows;
  } catch (error) {
    console.error('Failed to trash items:', error);
    throw new Error('خطا در انتقال به سطل زباله.', { cause: error });
  }
}

export async function restoreItems(
  ownerId: number,
  itemIds: number[]
): Promise<number> {
  if (itemIds.length === 0) return 0;
  try {
    const topItems = await db
      .select()
      .from(items)
      .where(and(eq(items.ownerId, ownerId), inArray(items.id, itemIds)));

    const allIds = await collectDescendantIds(ownerId, itemIds);
    const now = new Date();

    // Un-trash all items and descendants
    await db
      .update(items)
      .set({
        isTrashed: false,
        trashedAt: null,
        updatedAt: now,
      })
      .where(and(eq(items.ownerId, ownerId), inArray(items.id, allIds)));

    // If any restored top-level item had a parent that is still trashed or deleted, move it to root
    for (const item of topItems) {
      if (item.parentId !== null) {
        const parent = await getItemById(ownerId, item.parentId);
        if (!parent || parent.isTrashed) {
          await db
            .update(items)
            .set({ parentId: null, updatedAt: now })
            .where(and(eq(items.ownerId, ownerId), eq(items.id, item.id)));
        }
      }
    }

    return allIds.length;
  } catch (error) {
    console.error('Failed to restore items:', error);
    throw new Error('خطا در بازیابی فایل‌ها.', { cause: error });
  }
}

export async function deleteItemsPermanently(
  ownerId: number,
  itemIds: number[]
): Promise<string[]> {
  if (itemIds.length === 0) return [];
  try {
    const allIds = await collectDescendantIds(ownerId, itemIds);
    const deleted = await db.transaction(async (tx) => {
      const condition = and(eq(items.ownerId, ownerId), inArray(items.id, allIds));
      const rows = await tx.select({ storageKey: items.storageKey }).from(items).where(condition).for('update');
      await tx.delete(items).where(condition);
      return rows;
    });

    return deleted
      .map((r) => r.storageKey)
      .filter((k): k is string => Boolean(k));
  } catch (error) {
    console.error('Failed to delete items permanently:', error);
    throw new Error('خطا در حذف دائمی فایل‌ها.', { cause: error });
  }
}

export async function emptyTrash(ownerId: number): Promise<string[]> {
  try {
    const deleted = await db.transaction(async (tx) => {
      const condition = and(eq(items.ownerId, ownerId), eq(items.isTrashed, true));
      const rows = await tx.select({ storageKey: items.storageKey }).from(items).where(condition).for('update');
      await tx.delete(items).where(condition);
      return rows;
    });

    return deleted
      .map((r) => r.storageKey)
      .filter((k): k is string => Boolean(k));
  } catch (error) {
    console.error('Failed to empty trash:', error);
    throw new Error('خطا در خالی کردن سطل زباله.', { cause: error });
  }
}

export async function updateTextFileSize(
  ownerId: number,
  id: number,
  sizeBytes: number
): Promise<ItemRecord> {
  try {
    await db
      .update(items)
      .set({
        sizeBytes,
        updatedAt: new Date(),
      })
      .where(and(eq(items.ownerId, ownerId), eq(items.id, id)));

    const updated = await getItemById(ownerId, id);
    if (!updated) {
      throw new Error('فایل یافت نشد.');
    }
    return updated;
  } catch (error) {
    console.error('Failed to update file size:', error);
    throw new Error('خطا در ذخیره تغییرات فایل.', { cause: error });
  }
}

export async function getStorageStats(ownerId: number): Promise<StorageStats> {
  try {
    const rows = await db
      .select({
        kind: items.kind,
        mimeType: items.mimeType,
        sizeBytes: items.sizeBytes,
        isTrashed: items.isTrashed,
        name: items.name,
      })
      .from(items)
      .where(eq(items.ownerId, ownerId));

    let usedBytes = 0;
    let trashedBytes = 0;
    let totalFiles = 0;
    let totalFolders = 0;
    const byCategory = {
      images: 0,
      documents: 0,
      media: 0,
      code: 0,
      other: 0,
    };

    for (const row of rows) {
      const size = Number(row.sizeBytes) || 0;
      if (row.kind === 'folder') {
        if (!row.isTrashed) totalFolders++;
        continue;
      }

      usedBytes += size;
      if (row.isTrashed) {
        trashedBytes += size;
      } else {
        totalFiles++;
      }

      const mime = (row.mimeType || '').toLowerCase();
      const ext = row.name.split('.').pop()?.toLowerCase() || '';

      if (mime.startsWith('image/')) {
        byCategory.images += size;
      } else if (mime.startsWith('video/') || mime.startsWith('audio/')) {
        byCategory.media += size;
      } else if (
        mime.includes('pdf') ||
        mime.includes('word') ||
        mime.includes('document') ||
        mime.includes('sheet') ||
        mime.includes('excel') ||
        mime.includes('presentation') ||
        ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt'].includes(ext)
      ) {
        byCategory.documents += size;
      } else if (
        mime.startsWith('text/') ||
        mime.includes('json') ||
        mime.includes('javascript') ||
        mime.includes('xml') ||
        ['ts', 'tsx', 'js', 'jsx', 'py', 'sql', 'md', 'css', 'html', 'json', 'txt', 'csv', 'yml', 'yaml', 'sh'].includes(ext)
      ) {
        byCategory.code += size;
      } else {
        byCategory.other += size;
      }
    }

    return {
      usedBytes,
      trashedBytes,
      totalFiles,
      totalFolders,
      byCategory,
    };
  } catch (error) {
    console.error('Failed to calculate storage stats:', error);
    throw new Error('خطا در محاسبه فضای ذخیره‌سازی.', { cause: error });
  }
}
