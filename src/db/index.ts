import { drizzle } from 'drizzle-orm/mysql2';
import { createPool as createMysqlPool, type Pool } from 'mysql2/promise';
import { readFileSync } from 'node:fs';
import * as schema from './schema.ts';

declare global {
  var _mysqlPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._mysqlPool) {
    global._mysqlPool = createMysqlPool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      port: Number(process.env.SQL_PORT || 3306),
      connectionLimit: 10,
      connectTimeout: 15000,
      charset: 'utf8mb4',
      ssl: process.env.SQL_SSL_CA
        ? {
            ca: readFileSync(process.env.SQL_SSL_CA),
            servername: process.env.SQL_SSL_SERVERNAME || process.env.SQL_HOST,
          }
        : undefined,
    });
  }
  return global._mysqlPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema, mode: 'default' });
