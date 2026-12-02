import { auth } from "@/lib/auth/server";

export default auth.middleware({
  loginUrl: "/auth/sign-in",
  // /entrar/* checks the session itself so the invite code survives the trip through sign-in.
  publicRoutes: ["/", "/auth/sign-in", "/auth/sign-up", "/auth/esqueci-senha", "/entrar"],
});

export const config = {
  // Static files (incl. public/*.svg|png…) skip auth so the logged-out landing can load them.
  // /api/cron/* is called by Vercel Cron and checks its own secret.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/cron/|icons/|icon|apple-icon|.*\\.(?:svg|png|jpg|jpeg|webp|gif|ico)$).*)",
  ],
};
