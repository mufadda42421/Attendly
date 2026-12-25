import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { orgSettingsUpdateSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { FEATURE_KEYS } from "@/lib/org-presets";

function merge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const cur = out[k];
    if (v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur === "object" && !Array.isArray(cur)) {
      out[k] = merge(cur as Record<string, unknown>, v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi("org.settings");
  return ok({ org: { id: ctx.org.id, name: ctx.org.name, slug: ctx.org.slug, logoUrl: ctx.org.logoUrl, type: ctx.org.type, settings: ctx.settings, rolePermissions: ctx.org.rolePermissions } });
});

export const PATCH = apiRoute(async (req) => {
  const ctx = await requireOrgApi("org.settings");
  const data = await readJson(req, orgSettingsUpdateSchema);
  const info = await clientInfo();

  const patch = { ...(data.settings ?? {}) } as Record<string, unknown>;
  if (patch.features && typeof patch.features === "object") {
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(patch.features as Record<string, unknown>)) {
      if ((FEATURE_KEYS as readonly string[]).includes(k) && typeof v === "boolean") clean[k] = v;
    }
    // Manual attendance is the backbone of the product and always stays on.
    delete clean.manual_attendance;
    patch.features = clean;
  }
  // Guard against invalid academic year ranges
  const ay = patch.academicYear as { startDate?: string; endDate?: string } | null | undefined;
  if (ay && ay.startDate && ay.endDate && ay.endDate < ay.startDate) {
    throw new ApiError(422, "Academic year end date must be after the start date.");
  }

  const current = (ctx.org.settings ?? {}) as Record<string, unknown>;
  const merged = merge(current, patch);

  const org = await prisma.organization.update({
    where: { id: ctx.org.id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl || null } : {}),
      settings: merged as object,
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "org.settings_updated",
    entity: "Organization",
    entityId: ctx.org.id,
    meta: { keys: Object.keys(patch), nameChanged: data.name !== undefined && data.name !== ctx.org.name },
    ip: info.ip,
  });

  return ok({ ok: true, name: org.name });
});
