import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { getOrgContext } from '../../../lib/tenant';
import { signThreadToken } from '../../../lib/token';
import { db, schema } from '../../../lib/db';
import { eq, and } from 'drizzle-orm';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals, site }) => {
  const ctx = getOrgContext(locals);
  if (!ctx) return new Response('Unauthorized', { status: 401 });

  const { threadId, body } = await request.json().catch(() => ({}));
  const text = String(body ?? '').trim().slice(0, 4000);
  if (!threadId || !text) return new Response('Missing threadId or body', { status: 400 });

  // Verify the thread belongs to this org before writing.
  const [thread] = await db
    .select()
    .from(schema.threads)
    .where(and(eq(schema.threads.id, threadId), eq(schema.threads.orgId, ctx.orgId)))
    .limit(1);
  if (!thread) return new Response('Not found', { status: 404 });

  const [message] = await db
    .insert(schema.messages)
    .values({ threadId, orgId: ctx.orgId, sender: 'org', body: text })
    .returning();

  // Notify the customer by email with a magic link back to the thread.
  const [customer] = await db
    .select()
    .from(schema.customers)
    .where(eq(schema.customers.id, thread.customerId))
    .limit(1);

  const key = import.meta.env.RESEND_API_KEY;
  if (customer && key) {
    const token = signThreadToken({ threadId, customerId: customer.id, orgId: ctx.orgId });
    const threadUrl = new URL(`/c/${token}`, site ?? request.url).toString();
    await new Resend(key).emails
      .send({
        from: 'Getwebify <hello@getwebify.uk>',
        to: customer.email,
        subject: 'You have a new message',
        text: `Hi ${customer.name},\n\nYou have a new message. Read and reply here:\n\n${threadUrl}\n\n— Sent via Getwebify`,
      })
      .catch(() => {});
  }

  return Response.json({ message });
};
