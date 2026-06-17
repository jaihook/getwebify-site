import crypto from 'node:crypto';

/**
 * Stateless signed tokens for customer magic links (no account needed).
 * HMAC-SHA256 over a JSON payload + expiry. Tamper-proof and self-expiring.
 */

const SECRET =
  import.meta.env.MAGIC_LINK_SECRET ||
  import.meta.env.CLERK_SECRET_KEY ||
  'dev-insecure-secret-change-me';

const DEFAULT_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export interface ThreadTokenPayload {
  threadId: string;
  customerId: string;
  orgId: string;
}

const b64url = (buf: Buffer) =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) =>
  Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export function signThreadToken(payload: ThreadTokenPayload, ttlMs = DEFAULT_TTL_MS): string {
  const body = { ...payload, exp: Date.now() + ttlMs };
  const data = b64url(Buffer.from(JSON.stringify(body)));
  const sig = b64url(crypto.createHmac('sha256', SECRET).update(data).digest());
  return `${data}.${sig}`;
}

export function verifyThreadToken(token: string): ThreadTokenPayload | null {
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;

  const expected = b64url(crypto.createHmac('sha256', SECRET).update(data).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const body = JSON.parse(fromB64url(data).toString('utf8'));
    if (typeof body.exp !== 'number' || body.exp < Date.now()) return null;
    return { threadId: body.threadId, customerId: body.customerId, orgId: body.orgId };
  } catch {
    return null;
  }
}
