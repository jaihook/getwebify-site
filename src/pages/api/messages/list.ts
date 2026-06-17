import type { APIRoute } from 'astro';
import { getOrgContext } from '../../../lib/tenant';
import { db, schema } from '../../../lib/db';
import { eq, and, asc } from 'drizzle-orm';

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  const ctx = getOrgContext(locals);
  if (!ctx) return new Response('Unauthorized', { status: 401 });

  const threadId = url.searchParams.get('threadId');
  if (!threadId) return new Response('Missing threadId', { status: 400 });

  // org_id scope is the isolation boundary — a thread from another org returns nothing.
  const messages = await db
    .select()
    .from(schema.messages)
    .where(and(eq(schema.messages.threadId, threadId), eq(schema.messages.orgId, ctx.orgId)))
    .orderBy(asc(schema.messages.createdAt));

  return Response.json({ messages });
};
