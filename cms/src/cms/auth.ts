import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/* Passwords are stored as scrypt hashes. The session cookie holds a random
   token; the matching row lives in Postgres and expires after two weeks. */

const KEY = 32;

export const hashPassword = (password: string): string => {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, KEY).toString("hex");
  return `scrypt$${salt}$${hash}`;
};

export const verifyPassword = (password: string, stored: string): boolean => {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const next = scryptSync(password, salt, KEY);
  const prev = Buffer.from(hash, "hex");
  if (next.length !== prev.length) return false;
  return timingSafeEqual(next, prev);
};

export const newToken = (): string => randomBytes(32).toString("hex");

export const SESSION_COOKIE = "cms_session";
export const SESSION_DAYS = 14;

export const sessionCookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * SESSION_DAYS,
  secure: Boolean(process.env.RAILWAY_ENVIRONMENT),
});
