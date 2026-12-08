import "server-only";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { env } from "./env";

export type Role = "admin" | "manager" | "rep";
export interface SessionUser { id: string; email: string; fullName: string; role: Role }

const COOKIE = "ss_session";
const MAX_AGE = 60 * 60 * 12; // 12 hours

function key() {
  if (!env.sessionSecret || env.sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 random characters.");
  }
  return new TextEncoder().encode(env.sessionSecret);
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export async function startSession(userId: string) {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId)
    .setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES,
    path: "/", maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const [u] = await db()<{ id: string; email: string; full_name: string; role: Role; active: boolean }[]>`
      select id, email, full_name, role, active from users where id = ${payload.sub!}`;
    if (!u || !u.active) return null;
    return { id: u.id, email: u.email, fullName: u.full_name, role: u.role };
  } catch {
    return null;
  }
}

const RANK: Record<Role, number> = { rep: 1, manager: 2, admin: 3 };
export const hasRole = (u: SessionUser, min: Role) => RANK[u.role] >= RANK[min];

/** For server components: redirect to login when not signed in. */
export async function requirePageUser(min: Role = "rep"): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!hasRole(u, min)) redirect("/dashboard?denied=1");
  return u;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** For route handlers: throws 401/403. */
export async function requireApiUser(min: Role = "rep"): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Please sign in.");
  if (!hasRole(u, min)) throw new HttpError(403, "Your role does not allow this action.");
  return u;
}

export async function userCount() {
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from users`;
  return n;
}
