import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { verifyTurnstile } from '../../../lib/turnstile';
import { rateLimit } from '../../../lib/ratelimit';
import { getOrgBySlug } from '../../../lib/tenant';
import { signThreadToken } from '../../../lib/token';
import { db, schema } from '../../../lib/db';

export const prerender = false;

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v: string, max = 500) => v.replace(/[\r\n]+/g, ' ').slice(0, max).trim();

export const POST: APIRoute = async ({ request, redirect, site, clientAddress }) => {
  if (!rateLimit(`onboard:${clientAddress}`, 8, 60_000)) {
    return new Response('Too many requests', { status: 429 });
  }

  const form = await request.formData();

  // honeypot
  if (form.get('website')) return redirect('/thank-you');

  const orgSlug = clean(String(form.get('orgSlug') ?? ''), 80);
  const name = clean(String(form.get('name') ?? ''), 120);
  const email = clean(String(form.get('email') ?? ''), 254);
  const business = clean(String(form.get('business') ?? ''), 160);
  const projectType = clean(String(form.get('projectType') ?? ''), 100);
  const message = clean(String(form.get('message') ?? ''), 4000);
  const cfToken = String(form.get('cf-turnstile-response') ?? '');

  if (!orgSlug || !name || !email) return new Response('Missing required fields', { status: 400 });
  if (!EMAIL_RE.test(email)) return new Response('Invalid email address', { status: 400 });

  if (!(await verifyTurnstile(cfToken))) return new Response('Bot check failed', { status: 400 });

  const org = await getOrgBySlug(orgSlug);
  if (!org) return new Response('Unknown onboarding link', { status: 404 });

  // Create the customer, an opening thread, the welcome message + store the brief.
  const [customer] = await db
    .insert(schema.customers)
    .values({ orgId: org.clerkOrgId, name, email, status: 'new' })
    .returning();

  const [thread] = await db
    .insert(schema.threads)
    .values({ orgId: org.clerkOrgId, customerId: customer.id, subject: projectType || 'New enquiry' })
    .returning();

  await db.insert(schema.messages).values({
    threadId: thread.id,
    orgId: org.clerkOrgId,
    sender: 'customer',
    body: message || `New onboarding from ${name}${business ? ` (${business})` : ''}.`,
  });

  await db.insert(schema.onboardingSubmissions).values({
    orgId: org.clerkOrgId,
    customerId: customer.id,
    data: { name, email, business, projectType, message },
  });

  // Email the customer their magic link back into the conversation.
  const token = signThreadToken({ threadId: thread.id, customerId: customer.id, orgId: org.clerkOrgId });
  const threadUrl = new URL(`/c/${token}`, site ?? request.url).toString();

  const key = import.meta.env.RESEND_API_KEY;
  if (key) {
    const resend = new Resend(key);
    await resend.emails
      .send({
        from: 'Getwebify <hello@getwebify.uk>',
        to: email,
        subject: `Thanks ${name} — ${org.name} has your details`,
        text: `Hi ${name},\n\nThanks for completing onboarding with ${org.name}. You can follow up and message them any time here:\n\n${threadUrl}\n\n— Sent via Getwebify`,
      })
      .catch(() => {});
  }

  return redirect('/thank-you');
};
