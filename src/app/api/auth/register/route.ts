import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, ApiError, clientInfo } from "@/lib/api";
import { registerSchema } from "@/lib/validation";
import { hashPassword, createSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

export const POST = apiRoute(async (req) => {
  const info = await clientInfo();
  const rl = rateLimit(`register:${info.ip}`, 10, 60 * 60 * 1000);
  if (!rl.ok) throw new ApiError(429, "Too many sign-up attempts. Please try again later.");

  const data = await readJson(req, registerSchema);
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) throw new ApiError(409, "An account with this email already exists. Sign in instead.");

  const user = await prisma.user.create({
    data: { name: data.name, email: data.email, passwordHash: await hashPassword(data.password) },
  });

  // Claim any pending invitations addressed to this email.
  const invites = await prisma.membership.findMany({
    where: { invitedEmail: data.email, status: "INVITED", userId: null },
    orderBy: { createdAt: "asc" },
  });
  for (const inv of invites) {
    await prisma.membership.update({
      where: { id: inv.id },
      data: { userId: user.id, status: "ACTIVE", invitedEmail: null },
    });
  }

  await createSession(user.id, { activeOrgId: invites[0]?.orgId ?? null });
  await audit({
    orgId: invites[0]?.orgId ?? null,
    userId: user.id,
    actorEmail: user.email,
    action: "auth.register",
    entity: "User",
    entityId: user.id,
    ip: info.ip,
    userAgent: info.userAgent,
  });

  return ok({ user: { id: user.id, name: user.name, email: user.email }, hasOrg: invites.length > 0 }, 201);
});
