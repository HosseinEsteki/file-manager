import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { readFileSync } from 'node:fs';

dotenv.config();

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER must be set in environment variables.');
}
if (password === undefined) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'mysql',
  dbCredentials: {
    host: sqlHost,
    user: user,
    password: password,
    database: sqlDbName,
    port: Number(process.env.SQL_PORT || 3306),
    ssl: process.env.SQL_SSL_CA
      ? {
          ca: readFileSync(process.env.SQL_SSL_CA),
          servername: process.env.SQL_SSL_SERVERNAME || sqlHost,
        }
      : undefined,
  },
  verbose: true,
});
