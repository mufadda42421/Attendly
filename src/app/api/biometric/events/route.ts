import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, clientInfo, ApiError } from "@/lib/api";
import { GenericJsonAdapter, hashDeviceApiKey, ingestBiometricPunches } from "@/lib/biometric";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

const adapter = new GenericJsonAdapter();

/**
 * Biometric device webhook.
 * Headers: X-Device-Serial, X-Api-Key. Body: { events: [{ personCode, timestamp, direction }] }.
 */
export const POST = apiRoute(async (req) => {
  const info = await clientInfo();
  const serial = (req.headers.get("x-device-serial") ?? "").trim();
  const apiKey = (req.headers.get("x-api-key") ?? "").trim();
  if (!serial || !apiKey) throw new ApiError(401, "Missing X-Device-Serial or X-Api-Key header.");

  const device = await prisma.biometricDevice.findFirst({ where: { serial } });
  if (!device || !device.isActive) throw new ApiError(401, "Unknown or disabled device.");

  const expected = Buffer.from(device.apiKeyHash, "hex");
  const provided = Buffer.from(hashDeviceApiKey(apiKey), "hex");
  if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
    throw new ApiError(401, "Invalid device API key.");
  }

  const rl = rateLimit(`biometric:${device.id}`, 120, 60 * 1000);
  if (!rl.ok) throw new ApiError(429, "Too many device requests. Slow down.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.");
  }
  let punches;
  try {
    punches = adapter.normalize(body);
  } catch (e) {
    throw new ApiError(422, e instanceof Error ? e.message : "Invalid device payload.");
  }

  const results = await ingestBiometricPunches(device.orgId, punches);
  await prisma.biometricDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });

  const summary = {
    recorded: results.filter((r) => r.status === "recorded").length,
    duplicate: results.filter((r) => r.status === "duplicate").length,
    unknownPerson: results.filter((r) => r.status === "unknown_person").length,
    failed: results.filter((r) => r.status === "error").length,
  };
  await audit({
    orgId: device.orgId,
    action: "biometric.punches_received",
    entity: "BiometricDevice",
    entityId: device.id,
    meta: { serial, ...summary },
    ip: info.ip,
  });

  return ok({ ok: true, received: punches.length, summary, results });
});
