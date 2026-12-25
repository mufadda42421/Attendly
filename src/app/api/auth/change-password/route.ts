import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireUserApi, ApiError, clientInfo } from "@/lib/api";
import { changePasswordSchema } from "@/lib/validation";
import { hashPassword, verifyPassword, hashToken } from "@/lib/auth";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

export const POST = apiRoute(async (req) => {
  const auth = await requireUserApi();
  const info = await clientInfo();
  const rl = rateLimit(`pwchange:${auth.userId}`, 5, 15 * 60 * 1000);
  if (!rl.ok) throw new ApiError(429, "Too many attempts. Try again later.");

  const data = await readJson(req, changePasswordSchema);
  const valid = await verifyPassword(data.currentPassword, auth.user.passwordHash);
  if (!valid) throw new ApiError(400, "Your current password is incorrect.");

  await prisma.user.update({
    where: { id: auth.userId },
    data: { passwordHash: await hashPassword(data.newPassword) },
  });

  // Keep the current session, sign out every other session.
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  await prisma.session.deleteMany({
    where: { userId: auth.userId, ...(token ? { id: { not: hashToken(token) } } : {}) },
  });

  await audit({ userId: auth.userId, actorEmail: auth.user.email, action: "auth.password_changed", entity: "User", entityId: auth.userId, ip: info.ip });
  return ok({ ok: true });
});
