import { SESSION_COOKIE, sessionCookieOptions, verifyPassword } from "@/cms/auth";
import { createSession, databaseUrl, deleteSession, ensureDb, userByEmail, userForToken, type UserRow } from "@/cms/db";

/* The cookie jar Astro pages already have. Kept narrow so this file does not
   depend on a page. */

interface CookieJar {
  get(name: string): { value?: string } | undefined;
  set(name: string, value: string, options?: {
    httpOnly?: boolean;
    sameSite?: "lax" | "strict" | "none";
    path?: string;
    maxAge?: number;
    secure?: boolean;
  }): void;
  delete(name: string, options?: { path?: string }): void;
}

export const currentUser = async (cookies: CookieJar): Promise<UserRow | null> => {
  if (!databaseUrl()) return null;
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureDb();
  return (await userForToken(token)) ?? null;
};

export const signIn = async (cookies: CookieJar, email: string, password: string): Promise<UserRow | null> => {
  await ensureDb();
  const user = await userByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) return null;
  cookies.set(SESSION_COOKIE, await createSession(user.id), sessionCookieOptions());
  return user;
};

export const signOut = async (cookies: CookieJar): Promise<void> => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token && databaseUrl()) await deleteSession(token);
  cookies.delete(SESSION_COOKIE, { path: "/" });
};
