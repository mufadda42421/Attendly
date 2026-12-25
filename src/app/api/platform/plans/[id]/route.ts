import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, clientInfo, ApiError } from "@/lib/api";
import { planUpdateSchema } from "@/lib/validation";
import { requirePlatformAdminApi } from "@/lib/platform";
import { FEATURE_KEYS } from "@/lib/org-presets";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const admin = await requirePlatformAdminApi();
  const { id } = await params;
  const data = await readJson(req, planUpdateSchema);
  const info = await clientInfo();

  const plan = await prisma.plan.findUnique({ where: { id } });
  if (!plan) throw new ApiError(404, "Plan not found.");

  const validFeatures = new Set<string>(FEATURE_KEYS);
  if (data.features) {
    const invalid = data.features.filter((f) => !validFeatures.has(f));
    if (invalid.length) throw new ApiError(422, `Unknown features: ${invalid.join(", ")}`);
  }
  const currentLimits = (plan.limits ?? {}) as Record<string, number>;
  const nextLimits = data.limits ? { ...currentLimits, ...data.limits } : currentLimits;

  const updated = await prisma.plan.update({
    where: { id: plan.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.priceMonthly !== undefined ? { priceMonthly: data.priceMonthly } : {}),
      ...(data.priceYearly !== undefined ? { priceYearly: data.priceYearly } : {}),
      ...(data.limits !== undefined ? { limits: nextLimits } : {}),
      ...(data.features !== undefined ? { features: Array.from(new Set(data.features)) } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.isPublic !== undefined ? { isPublic: data.isPublic } : {}),
      ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
    },
  });

  await audit({
    userId: admin.id,
    actorEmail: admin.email,
    action: "platform.plan_updated",
    entity: "Plan",
    entityId: plan.id,
    meta: { changes: data },
    ip: info.ip,
  });

  return ok({ ok: true, plan: { id: updated.id, name: updated.name } });
});
