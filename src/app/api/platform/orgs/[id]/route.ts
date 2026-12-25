import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, clientInfo, ApiError } from "@/lib/api";
import { platformOrgUpdateSchema } from "@/lib/validation";
import { requirePlatformAdminApi } from "@/lib/platform";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const admin = await requirePlatformAdminApi();
  const { id } = await params;
  const data = await readJson(req, platformOrgUpdateSchema);
  const info = await clientInfo();

  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) throw new ApiError(404, "Organization not found.");

  if (data.planId) {
    const plan = await prisma.plan.findUnique({ where: { id: data.planId } });
    if (!plan) throw new ApiError(422, "Plan not found.");
  }

  const updated = await prisma.organization.update({
    where: { id: org.id },
    data: {
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.suspendedReason !== undefined ? { suspendedReason: data.suspendedReason || null } : {}),
    },
  });

  if (data.planId) {
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1);
    await prisma.subscription.upsert({
      where: { orgId: org.id },
      create: { orgId: org.id, planId: data.planId, status: data.subscriptionStatus ?? "ACTIVE", currentPeriodStart: now, currentPeriodEnd: periodEnd },
      update: { planId: data.planId, ...(data.subscriptionStatus ? { status: data.subscriptionStatus } : {}) },
    });
  } else if (data.subscriptionStatus) {
    await prisma.subscription.updateMany({ where: { orgId: org.id }, data: { status: data.subscriptionStatus } });
  }

  await audit({
    orgId: org.id,
    userId: admin.id,
    actorEmail: admin.email,
    action: data.status === "SUSPENDED" ? "platform.org_suspended" : data.status === "ACTIVE" ? "platform.org_activated" : "platform.org_updated",
    entity: "Organization",
    entityId: org.id,
    meta: { ...data, previousStatus: org.status },
    ip: info.ip,
  });

  return ok({ ok: true, org: { id: updated.id, status: updated.status } });
});
