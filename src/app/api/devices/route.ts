import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { generateDeviceApiKey } from "@/lib/biometric";
import { audit } from "@/lib/audit";

const deviceSchema = z.object({
  name: z.string().trim().min(2, "Enter a device name").max(60),
  serial: z.string().trim().min(2, "Enter the device serial").max(60),
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("settings.integrations");
  assertFeature(ctx, "biometric");
  const data = await readJson(req, deviceSchema);
  const info = await clientInfo();
  const dup = await prisma.biometricDevice.findFirst({ where: { orgId: ctx.org.id, serial: data.serial } });
  if (dup) throw new ApiError(409, "A device with this serial already exists.");
  const { apiKey, apiKeyHash } = generateDeviceApiKey();
  const device = await prisma.biometricDevice.create({
    data: { orgId: ctx.org.id, name: data.name, serial: data.serial, apiKeyHash },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "device.created", entity: "BiometricDevice", entityId: device.id, meta: { name: data.name, serial: data.serial }, ip: info.ip });
  // The API key is shown once and never stored in plain text.
  return ok({ ok: true, device: { id: device.id, name: device.name, serial: device.serial }, apiKey }, 201);
});
