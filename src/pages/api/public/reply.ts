import type { APIRoute } from 'astro';
import { verifyThreadToken } from '../../../lib/token';
import { rateLimit } from '../../../lib/ratelimit';
import { db, schema } from '../../../lib/db';

export const prerender = false;

// Public endpoint: a customer replies via their signed magic-link token (no account).
export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!rateLimit(`reply:${clientAddress}`, 20, 60_000)) {
    return new Response('Too many requests', { status: 429 });
  }

  const { token, body } = await request.json().catch(() => ({}));
  const payload = token ? verifyThreadToken(String(token)) : null;
  if (!payload) return new Response('Invalid or expired link', { status: 401 });

  const text = String(body ?? '').trim().slice(0, 4000);
  if (!text) return new Response('Empty message', { status: 400 });

  const [message] = await db
    .insert(schema.messages)
    .values({
      threadId: payload.threadId,
      orgId: payload.orgId,
      sender: 'customer',
      body: text,
    })
    .returning();

  return Response.json({ message });
};
