import { defineConfig } from 'drizzle-kit';
import { readFileSync, existsSync } from 'fs';

// Load DATABASE_URL from .env for CLI (drizzle-kit runs outside Vite).
if (!process.env.DATABASE_URL && existsSync('.env')) {
  readFileSync('.env', 'utf8').split('\n').forEach((line) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const eq = t.indexOf('=');
    if (eq === -1) return;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && process.env[k] === undefined) process.env[k] = v;
  });
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
