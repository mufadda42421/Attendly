import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("settings.integrations");
  assertFeature(ctx, "biometric");
  const { id } = await params;
  const data = await readJson(req, z.object({ isActive: z.boolean() }));
  const info = await clientInfo();
  const device = await prisma.biometricDevice.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!device) throw new ApiError(404, "Device not found.");
  const updated = await prisma.biometricDevice.update({ where: { id: device.id }, data: { isActive: data.isActive } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: data.isActive ? "device.enabled" : "device.disabled", entity: "BiometricDevice", entityId: device.id, meta: { serial: device.serial }, ip: info.ip });
  return ok({ ok: true, device: { id: updated.id, isActive: updated.isActive } });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("settings.integrations");
  const { id } = await params;
  const info = await clientInfo();
  const device = await prisma.biometricDevice.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!device) throw new ApiError(404, "Device not found.");
  await prisma.biometricDevice.delete({ where: { id: device.id } });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "device.deleted", entity: "BiometricDevice", entityId: device.id, meta: { serial: device.serial }, ip: info.ip });
  return ok({ ok: true });
});
