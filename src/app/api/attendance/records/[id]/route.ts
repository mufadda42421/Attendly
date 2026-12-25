import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { attendanceEditSchema } from "@/lib/validation";
import { recomputeRecordData, resolveSchedule, STATUS_META } from "@/lib/attendance";
import { audit } from "@/lib/audit";
import { notifyPerson } from "@/lib/notifications";
import { dateKey, todayDateOnly } from "@/lib/utils";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("attendance.edit");
  const { id } = await params;
  const data = await readJson(req, attendanceEditSchema);
  const info = await clientInfo();

  const record = await prisma.attendanceRecord.findFirst({
    where: { id, orgId: ctx.org.id },
    include: { person: { select: { id: true, fullName: true } }, session: { select: { kind: true, name: true } } },
  });
  if (!record) throw new ApiError(404, "Attendance record not found.");

  const today = todayDateOnly();
  const daysAgo = Math.round((today.getTime() - record.date.getTime()) / 86400000);
  if (daysAgo > ctx.settings.attendance.allowEditDays && !ctx.can("org.manage")) {
    throw new ApiError(422, `Records older than ${ctx.settings.attendance.allowEditDays} days can only be changed by an organization owner or admin.`);
  }

  const checkInAt = data.checkInAt !== undefined ? (data.checkInAt ? new Date(data.checkInAt) : null) : record.checkInAt;
  const checkOutAt = data.checkOutAt !== undefined ? (data.checkOutAt ? new Date(data.checkOutAt) : null) : record.checkOutAt;
  if (checkInAt && checkOutAt && checkOutAt.getTime() <= checkInAt.getTime()) {
    throw new ApiError(422, "Check-out time must be after check-in time.");
  }
  const breakMinutes = data.breakMinutes ?? record.breakMinutes;
  const schedule = await resolveSchedule(ctx.org.id, record.personId, record.date, ctx.settings);
  const metrics = recomputeRecordData({ checkInAt, checkOutAt, breakMinutes }, schedule);

  const updated = await prisma.attendanceRecord.update({
    where: { id: record.id },
    data: {
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.note !== undefined ? { note: data.note || null } : {}),
      ...(data.isRemote !== undefined ? { isRemote: data.isRemote } : {}),
      ...(data.method !== undefined ? { method: data.method } : {}),
      checkInAt,
      checkOutAt,
      breakMinutes,
      ...metrics,
      markedById: ctx.user.id,
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "attendance.edited",
    entity: "AttendanceRecord",
    entityId: record.id,
    meta: {
      date: dateKey(record.date),
      person: record.person.fullName,
      before: { status: record.status, checkInAt: record.checkInAt, checkOutAt: record.checkOutAt, note: record.note },
      after: { status: updated.status, checkInAt: updated.checkInAt, checkOutAt: updated.checkOutAt, note: updated.note },
    },
    ip: info.ip,
  });

  await notifyPerson(record.personId, {
    orgId: ctx.org.id,
    type: "CORRECTION",
    title: "Attendance record corrected",
    body: `${dateKey(record.date)}: your attendance was updated to ${STATUS_META[updated.status].label}.`,
    link: "/me",
  });

  return ok({ ok: true, record: { id: updated.id, status: updated.status, workedMinutes: updated.workedMinutes, overtimeMinutes: updated.overtimeMinutes, lateMinutes: updated.lateMinutes } });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("attendance.delete");
  const { id } = await params;
  const info = await clientInfo();
  const record = await prisma.attendanceRecord.findFirst({
    where: { id, orgId: ctx.org.id },
    include: { person: { select: { fullName: true } } },
  });
  if (!record) throw new ApiError(404, "Attendance record not found.");
  await prisma.attendanceRecord.delete({ where: { id: record.id } });
  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "attendance.deleted",
    entity: "AttendanceRecord",
    entityId: record.id,
    meta: { date: dateKey(record.date), person: record.person.fullName, status: record.status },
    ip: info.ip,
  });
  return ok({ ok: true });
});
