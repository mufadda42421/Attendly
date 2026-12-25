import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";

export const SESSION_COOKIE = "attendly_session";
const SESSION_TTL_DAYS = 30;

function pepper() {
  return process.env.PASSWORD_PEPPER ?? "";
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password + pepper(), 11);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password + pepper(), hash);
  } catch {
    return false;
  }
}

/** Deterministic keyed hash for session tokens, QR-less secrets and API keys. */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(`${token}${process.env.SESSION_SECRET ?? ""}`).digest("hex");
}

export function newToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export async function getClientInfo() {
  const h = await headers();
  const fwd = h.get("x-forwarded-for");
  return {
    ip: (fwd ? fwd.split(",")[0] : h.get("x-real-ip"))?.trim() || "local",
    userAgent: h.get("user-agent") ?? undefined,
  };
}

export async function createSession(userId: string, opts?: { activeOrgId?: string | null }) {
  const token = newToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400000);
  const info = await getClientInfo();
  await prisma.session.create({
    data: {
      id: hashToken(token),
      userId,
      activeOrgId: opts?.activeOrgId ?? null,
      expiresAt,
      ip: info.ip,
      userAgent: info.userAgent,
    },
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return token;
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { id: hashToken(token) } });
  }
  store.delete(SESSION_COOKIE);
}

export type AuthSession = Awaited<ReturnType<typeof loadAuth>>;

async function loadAuth() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { id: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.deleteMany({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return session;
}

/** Current session + user (cached per request). */
export const getAuth = cache(loadAuth);

export async function requireUser() {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  return auth;
}

export async function setActiveOrg(orgId: string | null) {
  const auth = await getAuth();
  if (!auth) return;
  await prisma.session.update({ where: { id: auth.id }, data: { activeOrgId: orgId } }).catch(() => {});
}
