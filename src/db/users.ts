import { and, eq, isNotNull } from 'drizzle-orm';
import { db } from './index.ts';
import { users, type UserRecord } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null
): Promise<UserRecord> {
  try {
    await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        photoUrl: photoUrl ?? null,
      })
      .onDuplicateKeyUpdate({
        set: {
          email,
          displayName: displayName ?? null,
          photoUrl: photoUrl ?? null,
        },
      });

    const user = await getUserByUid(uid);
    if (!user) throw new Error('User not found after upsert.');
    return user;
  } catch (error) {
    console.error('Failed to upsert user record:', error);
    throw new Error('خطا در همگام‌سازی اطلاعات کاربری.', { cause: error });
  }
}

export async function getUserByUid(uid: string): Promise<UserRecord | undefined> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to query user by uid:', error);
    throw new Error('خطا در دریافت اطلاعات کاربری.', { cause: error });
  }
}

export async function getUserById(id: number): Promise<UserRecord | undefined> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to query user by id:', error);
    throw new Error('خطا در دریافت اطلاعات کاربری.', { cause: error });
  }
}

export async function getUserByUsername(
  username: string
): Promise<UserRecord | undefined> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to query user by username:', error);
    throw new Error('خطا در بررسی نام کاربری.', { cause: error });
  }
}

export async function hasClaimedAdmin(): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    console.error('Failed to check admin setup state:', error);
    throw new Error('خطا در بررسی وضعیت حساب مدیر.', { cause: error });
  }
}

export async function claimInitialAdmin(
  username: string,
  passwordHash: string,
  displayName?: string
): Promise<UserRecord> {
  try {
    return await db.transaction(async (tx) => {
      const existingAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
        .limit(1);

      if (existingAdmins.length > 0) {
        throw new Error('حساب مدیر قبلاً تنظیم شده است. لطفاً وارد شوید.');
      }

      const existingSameUsername = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username))
        .limit(1);

      if (existingSameUsername.length > 0) {
        await tx
          .update(users)
          .set({
            passwordHash,
            role: 'admin',
            displayName: displayName?.trim() || 'مدیر سیستم',
          })
          .where(eq(users.id, existingSameUsername[0].id));
        const [updated] = await tx.select().from(users).where(eq(users.id, existingSameUsername[0].id)).limit(1);
        return updated;
      }

      const [created] = await tx
        .insert(users)
        .values({
          uid: `local:${username}`,
          username,
          passwordHash,
          role: 'admin',
          email: `${username}@abrdrive.local`,
          displayName: displayName?.trim() || 'مدیر سیستم',
        })
        .$returningId();

      const [user] = await tx.select().from(users).where(eq(users.id, created.id)).limit(1);
      return user;
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('قبلاً تنظیم')) {
      throw error;
    }
    console.error('Failed to claim initial admin:', error);
    throw new Error('خطا در ثبت حساب مدیر اولیه.', { cause: error });
  }
}

export async function upsertEnvAdminUser(username: string): Promise<UserRecord> {
  try {
    const existing = await getUserByUsername(username);
    if (existing) {
      if (existing.role !== 'admin') {
        await db
          .update(users)
          .set({ role: 'admin' })
          .where(eq(users.id, existing.id));
        const updated = await getUserById(existing.id);
        if (!updated) throw new Error('User not found after update.');
        return updated;
      }
      return existing;
    }

    await db
      .insert(users)
      .values({
        uid: `local:${username}`,
        username,
        role: 'admin',
        email: `${username}@abrdrive.local`,
        displayName: 'مدیر سیستم',
      })
      .onDuplicateKeyUpdate({
        set: {
          username,
          role: 'admin',
        },
      });

    const user = await getUserByUsername(username);
    if (!user) throw new Error('User not found after upsert.');
    return user;
  } catch (error) {
    console.error('Failed to upsert env admin user:', error);
    throw new Error('خطا در ورود به حساب مدیر.', { cause: error });
  }
}

export async function createLocalUser(
  username: string,
  passwordHash: string,
  displayName?: string
): Promise<UserRecord> {
  try {
    const existing = await getUserByUsername(username);
    if (existing) {
      throw new Error('این نام کاربری قبلاً ثبت شده است.');
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: `local:${username}`,
        username,
        passwordHash,
        role: 'user',
        email: `${username}@abrdrive.local`,
        displayName: displayName?.trim() || username,
      })
      .$returningId();

    const user = await getUserById(created.id);
    if (!user) throw new Error('User not found after insert.');
    return user;
  } catch (error) {
    if (error instanceof Error && error.message.includes('قبلاً ثبت شده')) {
      throw error;
    }
    console.error('Failed to create local user:', error);
    throw new Error('خطا در ایجاد حساب کاربری جدید.', { cause: error });
  }
}

export async function updateUserPassword(
  userId: number,
  passwordHash: string
): Promise<void> {
  try {
    await db
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, userId));
  } catch (error) {
    console.error('Failed to update user password:', error);
    throw new Error('خطا در تغییر رمز عبور.', { cause: error });
  }
}

export async function updateUserCredentials(
  userId: number,
  updates: {
    newUsername?: string;
    newPasswordHash?: string;
    displayName?: string;
  }
): Promise<UserRecord> {
  try {
    return await db.transaction(async (tx) => {
      const currentRows = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      const current = currentRows[0];
      if (!current) {
        throw new Error('حساب کاربری یافت نشد.');
      }

      const patch: Partial<typeof users.$inferInsert> = {};

      if (updates.newUsername && updates.newUsername !== current.username) {
        const conflict = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, updates.newUsername))
          .limit(1);
        if (conflict.length > 0 && conflict[0].id !== userId) {
          throw new Error('این نام کاربری قبلاً توسط حساب دیگری استفاده شده است.');
        }
        patch.username = updates.newUsername;
        if (current.uid.startsWith('local:')) {
          patch.uid = `local:${updates.newUsername}`;
          patch.email = `${updates.newUsername}@abrdrive.local`;
        }
      }

      if (updates.newPasswordHash) {
        patch.passwordHash = updates.newPasswordHash;
      }

      if (updates.displayName !== undefined && updates.displayName.trim()) {
        patch.displayName = updates.displayName.trim().slice(0, 80);
      }

      if (Object.keys(patch).length === 0) {
        return current;
      }

      await tx
        .update(users)
        .set(patch)
        .where(eq(users.id, userId));

      const [updated] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      return updated;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('استفاده شده') || error.message.includes('یافت نشد'))
    ) {
      throw error;
    }
    console.error('Failed to update user credentials:', error);
    throw new Error('خطا در بروزرسانی نام کاربری و رمز عبور.', { cause: error });
  }
}

