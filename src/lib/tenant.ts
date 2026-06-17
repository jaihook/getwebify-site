import { db, schema } from './db';
import { eq, and } from 'drizzle-orm';

/**
 * Tenant helpers. The active org_id ALWAYS comes from the Clerk session
 * (Astro.locals.auth()), never from request bodies or query params.
 */

export interface OrgContext {
  userId: string;
  orgId: string;
  orgSlug: string;
}

/** Read the signed-in user's active org from Clerk locals. Returns null if none. */
export function getOrgContext(locals: App.Locals): OrgContext | null {
  const auth = locals.auth();
  if (!auth.userId || !auth.orgId) return null;
  return { userId: auth.userId, orgId: auth.orgId, orgSlug: auth.orgSlug ?? auth.orgId };
}

/** Idempotently mirror the Clerk org into our DB so we can FK customers/threads to it. */
export async function ensureOrg(orgId: string, slug: string, name?: string) {
  await db
    .insert(schema.organizations)
    .values({ clerkOrgId: orgId, slug, name: name ?? slug })
    .onConflictDoNothing();
}

/** Resolve an org row by its public slug (used by the public onboarding page). */
export async function getOrgBySlug(slug: string) {
  const rows = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, slug))
    .limit(1);
  return rows[0] ?? null;
}

/** Guard helper: fetch a customer only if it belongs to this org. */
export async function getOwnedCustomer(orgId: string, customerId: string) {
  const rows = await db
    .select()
    .from(schema.customers)
    .where(and(eq(schema.customers.id, customerId), eq(schema.customers.orgId, orgId)))
    .limit(1);
  return rows[0] ?? null;
}
