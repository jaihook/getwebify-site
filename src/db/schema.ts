import { pgTable, pgEnum, text, uuid, timestamp, jsonb, index } from 'drizzle-orm/pg-core';

/**
 * Multi-tenant data model. Tenant = a Getwebify client, keyed by Clerk Organization id.
 * Every tenant-owned row carries org_id; all app queries MUST scope by the org_id
 * derived from the Clerk session — never from client input.
 */

export const senderType = pgEnum('sender_type', ['org', 'customer']);

// Mirrors a Clerk Organization. Synced on first app load / Clerk webhook.
export const organizations = pgTable('organizations', {
  clerkOrgId: text('clerk_org_id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// A tenant's own customer (the people they onboard + message). Not a Clerk user.
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    status: text('status').notNull().default('new'), // new | active | archived
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ orgIdx: index('customers_org_idx').on(t.orgId) })
);

export const threads = pgTable(
  'threads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: text('org_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    subject: text('subject').notNull().default('Conversation'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ orgIdx: index('threads_org_idx').on(t.orgId) })
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    threadId: uuid('thread_id').notNull(),
    orgId: text('org_id').notNull(),
    sender: senderType('sender').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    threadIdx: index('messages_thread_idx').on(t.threadId),
    orgIdx: index('messages_org_idx').on(t.orgId),
  })
);

export const onboardingSubmissions = pgTable(
  'onboarding_submissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: text('org_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    data: jsonb('data').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ orgIdx: index('onboarding_org_idx').on(t.orgId) })
);

export type Organization = typeof organizations.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Thread = typeof threads.$inferSelect;
export type Message = typeof messages.$inferSelect;
