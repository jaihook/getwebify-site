import { clerkMiddleware, createRouteMatcher } from '@clerk/astro/server';

// App dashboard + tenant-scoped APIs require a signed-in user with an active org.
// Public surfaces (customer onboarding + magic-link replies) live under
// /onboard, /c, /api/onboarding and /api/public and are intentionally NOT matched.
const isProtectedRoute = createRouteMatcher([
  '/app(.*)',
  '/api/messages(.*)',
  '/api/customers(.*)',
]);

export const onRequest = clerkMiddleware((auth, context) => {
  if (isProtectedRoute(context.request)) {
    const { userId, redirectToSignIn } = auth();
    if (!userId) return redirectToSignIn();
  }
});
