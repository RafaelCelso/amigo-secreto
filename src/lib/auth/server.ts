import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";
import { redirect } from "next/navigation";
import { connection } from "next/server";

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
});

export type SessionUser = { id: string; name: string; email: string };

export async function getUser(): Promise<SessionUser | null> {
  await connection(); // session-dependent: always render per request
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user) return null;
  return { id: user.id, name: user.name ?? "", email: user.email };
}

/** For pages: redirect to sign-in when there is no session. */
export async function requireUser(redirectTo?: string): Promise<SessionUser> {
  const user = await getUser();
  if (!user) {
    redirect(redirectTo ? `/auth/sign-in?redirectTo=${encodeURIComponent(redirectTo)}` : "/auth/sign-in");
  }
  return user;
}
