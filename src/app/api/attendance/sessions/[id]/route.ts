import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { sessionUpdateSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("attendance.sessions");
  const { id } = await params;
  const data = await readJson(req, sessionUpdateSchema);
  const info = await clientInfo();

  const session = await prisma.attendanceSession.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!session) throw new ApiError(404, "Session not found.");
  if (data.allowQr) assertFeature(ctx, "qr_attendance");
  if (data.allowPin) assertFeature(ctx, "pin_attendance");
  if (data.allowSelf) assertFeature(ctx, "self_service");

  const patch: {
    status?: "OPEN" | "CLOSED";
    closedAt?: Date | null;
    qrExpiresAt?: Date | null;
    allowQr?: boolean;
    allowPin?: boolean;
    allowSelf?: boolean;
    allowLocation?: boolean;
    name?: string;
  } = {};

  if (data.status) {
    patch.status = data.status;
    patch.closedAt = data.status === "CLOSED" ? new Date() : null;
  }
  if (data.extendMinutes) {
    const base = session.qrExpiresAt && session.qrExpiresAt.getTime() > Date.now() ? session.qrExpiresAt.getTime() : Date.now();
    patch.qrExpiresAt = new Date(base + data.extendMinutes * 60000);
  }
  if (data.allowQr !== undefined) patch.allowQr = data.allowQr;
  if (data.allowPin !== undefined) patch.allowPin = data.allowPin;
  if (data.allowSelf !== undefined) patch.allowSelf = data.allowSelf;
  if (data.allowLocation !== undefined) patch.allowLocation = data.allowLocation;
  if (data.name !== undefined) patch.name = data.name;

  const updated = await prisma.attendanceSession.update({ where: { id: session.id }, data: patch });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: data.status === "CLOSED" ? "attendance.session_closed" : "attendance.session_updated",
    entity: "AttendanceSession",
    entityId: session.id,
    meta: { name: updated.name, patch: Object.keys(patch) },
    ip: info.ip,
  });

  return ok({ ok: true, session: { id: updated.id, status: updated.status, qrExpiresAt: updated.qrExpiresAt?.toISOString() ?? null } });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("attendance.sessions");
  const { id } = await params;
  const info = await clientInfo();
  const session = await prisma.attendanceSession.findFirst({ where: { id, orgId: ctx.org.id }, include: { _count: { select: { records: true } } } });
  if (!session) throw new ApiError(404, "Session not found.");
  if (session.kind === "DAILY") throw new ApiError(422, "Daily register sessions are managed automatically and cannot be deleted.");
  await prisma.attendanceSession.delete({ where: { id: session.id } });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "attendance.session_deleted",
    entity: "AttendanceSession",
    entityId: session.id,
    meta: { name: session.name, records: session._count.records },
    ip: info.ip,
  });
  return ok({ ok: true });
});
