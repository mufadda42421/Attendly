import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, ApiError, clientInfo } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import { verifyPassword, createSession } from "@/lib/auth";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

export const POST = apiRoute(async (req) => {
  const info = await clientInfo();
  const ipLimit = rateLimit(`login:ip:${info.ip}`, 30, 10 * 60 * 1000);
  if (!ipLimit.ok) throw new ApiError(429, `Too many sign-in attempts. Try again in ${ipLimit.retryAfterSeconds}s.`);

  const data = await readJson(req, loginSchema);
  const emailLimit = rateLimit(`login:email:${data.email}`, 10, 10 * 60 * 1000);
  if (!emailLimit.ok) throw new ApiError(429, `Too many sign-in attempts for this account. Try again in ${emailLimit.retryAfterSeconds}s.`);

  const user = await prisma.user.findUnique({ where: { email: data.email } });
  const valid = user ? await verifyPassword(data.password, user.passwordHash) : false;
  if (!user || !valid) {
    await audit({ actorEmail: data.email, action: "auth.login_failed", ip: info.ip, userAgent: info.userAgent });
    throw new ApiError(401, "Email or password is incorrect.");
  }

  resetRateLimit(`login:email:${data.email}`);
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE", org: { status: "ACTIVE" } },
    orderBy: { createdAt: "asc" },
    select: { orgId: true },
  });
  await createSession(user.id, { activeOrgId: membership?.orgId ?? null });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ orgId: membership?.orgId ?? null, userId: user.id, actorEmail: user.email, action: "auth.login", ip: info.ip, userAgent: info.userAgent });

  return ok({
    user: { id: user.id, name: user.name, email: user.email },
    hasOrg: Boolean(membership),
    isPlatformAdmin: user.isPlatformAdmin,
  });
});
