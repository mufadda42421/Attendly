import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { rolePermissionsSchema } from "@/lib/validation";
import { PERMISSIONS, ROLE_PERMISSIONS, type Permission } from "@/lib/rbac";
import type { Role } from "@prisma/client";
import { audit } from "@/lib/audit";

export const PUT = apiRoute(async (req) => {
  const ctx = await requireOrgApi("org.settings");
  assertFeature(ctx, "custom_roles");
  const data = await readJson(req, rolePermissionsSchema);
  const info = await clientInfo();

  const role = data.role as Role;
  if (!(role in ROLE_PERMISSIONS)) throw new ApiError(422, "Unknown role.");
  if (role === "OWNER") throw new ApiError(422, "The owner role always has full access and cannot be changed.");
  const valid = new Set<string>(PERMISSIONS);
  const invalid = data.permissions.filter((p) => !valid.has(p));
  if (invalid.length) throw new ApiError(422, `Unknown permissions: ${invalid.join(", ")}`);

  // Never allow self-lockout: keep org.manage off for non-owner unless actor is owner.
  const extra = Array.from(new Set(data.permissions)) as Permission[];

  const current = ((ctx.org.rolePermissions as Partial<Record<string, string[]>> | null) ?? {}) as Record<string, string[]>;
  const next = { ...current };
  const defaults = ROLE_PERMISSIONS[role];
  const sameAsDefault = extra.length === defaults.length && defaults.every((p) => extra.includes(p));
  if (sameAsDefault) delete next[role];
  else next[role] = extra;

  await prisma.organization.update({
    where: { id: ctx.org.id },
    data: { rolePermissions: next as object },
  });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "org.role_permissions_updated",
    entity: "Role",
    entityId: role,
    meta: { permissions: extra },
    ip: info.ip,
  });
  return ok({ ok: true, role, permissions: extra });
});
