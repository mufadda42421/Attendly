import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { sessionSchema } from "@/lib/validation";
import { newToken } from "@/lib/auth";
import { toDateOnly } from "@/lib/utils";
import { audit } from "@/lib/audit";
import { qrForToken } from "@/lib/qr";

export const GET = apiRoute(async (req) => {
  const ctx = await requireOrgApi("attendance.view");
  const url = new URL(req.url);
  const date = url.searchParams.get("date");
  const sessions = await prisma.attendanceSession.findMany({
    where: {
      orgId: ctx.org.id,
      ...(date ? { date: toDateOnly(date) } : {}),
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 50,
  });
  return ok({ sessions });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("attendance.sessions");
  const data = await readJson(req, sessionSchema);
  const info = await clientInfo();

  const anyMethod = data.allowQr || data.allowPin || data.allowSelf;
  if (!anyMethod) throw new ApiError(422, "Turn on at least one check-in method (QR, PIN or self check-in).");
  if (data.allowQr) assertFeature(ctx, "qr_attendance");
  if (data.allowPin) assertFeature(ctx, "pin_attendance");
  if (data.allowSelf) assertFeature(ctx, "self_service");
  if (data.allowLocation) assertFeature(ctx, "location_attendance");

  if (data.groupId) {
    const group = await prisma.group.findFirst({ where: { id: data.groupId, orgId: ctx.org.id }, select: { id: true } });
    if (!group) throw new ApiError(422, "Group not found in this organization.");
  }

  const date = toDateOnly(data.date);
  const qrToken = data.allowQr ? newToken(18) : null;
  const validity = data.qrValidityMinutes ?? 0;
  const qrExpiresAt = qrToken && validity > 0 ? new Date(Date.now() + validity * 60000) : null;
  const useOrgFence = data.allowLocation && (data.latitude == null || data.longitude == null);

  const session = await prisma.attendanceSession.create({
    data: {
      orgId: ctx.org.id,
      name: data.name,
      kind: data.kind,
      date,
      groupId: data.groupId || null,
      startTime: data.startTime || null,
      endTime: data.endTime || null,
      allowQr: data.allowQr,
      allowPin: data.allowPin,
      allowSelf: data.allowSelf,
      allowLocation: data.allowLocation,
      qrToken,
      qrExpiresAt,
      lateAfter: data.lateAfter || null,
      note: data.note || null,
      latitude: data.latitude ?? (useOrgFence ? ctx.settings.geofence.lat : null),
      longitude: data.longitude ?? (useOrgFence ? ctx.settings.geofence.lng : null),
      radiusMeters: data.radiusMeters ?? ctx.settings.geofence.radiusMeters,
      createdById: ctx.user.id,
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "attendance.session_created",
    entity: "AttendanceSession",
    entityId: session.id,
    meta: { name: session.name, kind: session.kind, allowQr: session.allowQr, allowPin: session.allowPin },
    ip: info.ip,
  });

  const qr = qrToken ? await qrForToken(qrToken) : null;
  return ok({ ok: true, session: { id: session.id, qrToken, qrUrl: qr?.url ?? null, qrDataUrl: qr?.dataUrl ?? null } }, 201);
});
