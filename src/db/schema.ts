import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  customType,
  index,
  int,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/mysql-core';

const caseSensitiveId = customType<{ data: string; config: { length: number }; configRequired: true }>({
  dataType(config) {
    return `varchar(${config.length}) character set utf8mb4 collate utf8mb4_bin`;
  },
});

export const users = mysqlTable('users', {
  id: int('id').autoincrement().primaryKey(),
  uid: caseSensitiveId('uid', { length: 255 }).notNull().unique(),
  username: varchar('username', { length: 32 }).unique(),
  passwordHash: text('password_hash'),
  role: varchar('role', { length: 32 }).notNull().default('user'),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  storageQuotaBytes: bigint('storage_quota_bytes', { mode: 'number' })
    .notNull()
    .default(5368709120), // 5 GB
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const items = mysqlTable(
  'items',
  {
    id: int('id').autoincrement().primaryKey(),
    ownerId: int('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    parentId: int('parent_id'),
    name: text('name').notNull(),
    kind: text('kind').notNull(), // 'folder' | 'file'
    mimeType: text('mime_type'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    storageKey: text('storage_key'),
    isStarred: boolean('is_starred').notNull().default(false),
    isTrashed: boolean('is_trashed').notNull().default(false),
    trashedAt: timestamp('trashed_at'),
    isShared: boolean('is_shared').notNull().default(false),
    shareToken: caseSensitiveId('share_token', { length: 64 }).unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('items_owner_parent_idx').on(table.ownerId, table.parentId),
    index('items_owner_trashed_idx').on(table.ownerId, table.isTrashed),
    index('items_owner_starred_idx').on(table.ownerId, table.isStarred),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  items: many(items),
}));

export const itemsRelations = relations(items, ({ one }) => ({
  owner: one(users, {
    fields: [items.ownerId],
    references: [users.id],
  }),
}));

export type UserRecord = typeof users.$inferSelect;
export type ItemRecord = typeof items.$inferSelect;
