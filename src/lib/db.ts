import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import * as schema from '../db/schema';

const connectionString =
  import.meta.env.DATABASE_URL ?? process.env.DATABASE_URL;

if (!connectionString) {
  // Surfaced at request time on app routes, not at build (marketing pages don't import this).
  console.warn('[db] DATABASE_URL is not set — app/DB routes will fail until it is configured.');
}

const sql = neon(connectionString ?? '');
export const db = drizzle(sql, { schema });
export { schema };
