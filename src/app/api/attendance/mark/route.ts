import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { attendanceMarkSchema } from "@/lib/validation";
import { addDays, dateKey, todayDateOnly, toDateOnly } from "@/lib/utils";
import { ensureDailySession, STATUS_META } from "@/lib/attendance";
import { audit } from "@/lib/audit";
import { notifyPerson } from "@/lib/notifications";

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("attendance.mark");
  const data = await readJson(req, attendanceMarkSchema);
  const info = await clientInfo();

  const date = toDateOnly(data.date);
  if (Number.isNaN(date.getTime())) throw new ApiError(422, "Invalid date.");
  const today = todayDateOnly();

  if (date.getTime() > today.getTime() && !ctx.settings.attendance.allowFutureDates) {
    throw new ApiError(422, "Marking attendance for future dates is turned off in organization settings.");
  }
  const daysAgo = Math.round((today.getTime() - date.getTime()) / 86400000);
  if (daysAgo > 0) {
    if (!ctx.can("attendance.edit")) {
      throw new ApiError(403, "You can only mark attendance for today. Editing past attendance needs the edit permission.", undefined, "FORBIDDEN");
    }
    if (daysAgo > ctx.settings.attendance.allowEditDays && !ctx.can("org.manage")) {
      throw new ApiError(
        422,
        `Attendance older than ${ctx.settings.attendance.allowEditDays} days can only be changed by an organization owner or admin.`,
      );
    }
  }

  const entries = Array.from(new Map(data.entries.map((e) => [e.personId, e])).values());
  const personIds = entries.map((e) => e.personId);
  const people = await prisma.person.findMany({
    where: { orgId: ctx.org.id, id: { in: personIds } },
    select: { id: true, code: true, fullName: true },
  });
  const personMap = new Map(people.map((p) => [p.id, p]));
  const missing = personIds.filter((id) => !personMap.has(id));
  if (missing.length) throw new ApiError(422, "One or more people do not belong to this organization.");

  const session = await ensureDailySession(ctx.org.id, date, { createdById: ctx.user.id });
  const existing = await prisma.attendanceRecord.findMany({ where: { sessionId: session.id, personId: { in: personIds } } });
  const existingMap = new Map(existing.map((r) => [r.personId, r]));

  let created = 0;
  let updated = 0;
  let unchanged = 0;
  const corrections: { personId: string; fullName: string; status: string }[] = [];

  for (const entry of entries) {
    const person = personMap.get(entry.personId)!;
    const prev = existingMap.get(entry.personId);
    const note = entry.note?.trim() ? entry.note.trim() : null;
    const clearsTimes = ["ABSENT", "ON_LEAVE", "EXCUSED"].includes(entry.status);

    if (!prev) {
      await prisma.attendanceRecord.create({
        data: {
          orgId: ctx.org.id,
          sessionId: session.id,
          personId: entry.personId,
          date,
          status: entry.status,
          method: "MANUAL",
          note,
          markedById: ctx.user.id,
        },
      });
      created++;
      if (dateKey(date) !== dateKey(today)) corrections.push({ personId: entry.personId, fullName: person.fullName, status: entry.status });
      continue;
    }

    if (prev.status === entry.status && (prev.note ?? null) === note && !clearsTimes) {
      unchanged++;
      continue;
    }
    if (prev.status === entry.status && (prev.note ?? null) === note) {
      unchanged++;
      continue;
    }

    await prisma.attendanceRecord.update({
      where: { id: prev.id },
      data: {
        status: entry.status,
        note,
        method: "MANUAL",
        markedById: ctx.user.id,
        ...(clearsTimes
          ? {
              checkInAt: null,
              checkOutAt: null,
              workedMinutes: null,
              overtimeMinutes: 0,
              lateMinutes: 0,
              earlyLeaveMinutes: 0,
              breakMinutes: 0,
              isRemote: false,
            }
          : {}),
      },
    });
    updated++;
    corrections.push({ personId: entry.personId, fullName: person.fullName, status: entry.status });
  }

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "attendance.marked",
    entity: "AttendanceSession",
    entityId: session.id,
    meta: { date: dateKey(date), created, updated, unchanged },
    ip: info.ip,
  });

  for (const c of corrections) {
    await notifyPerson(c.personId, {
      orgId: ctx.org.id,
      type: "CORRECTION",
      title: "Attendance updated",
      body: `${dateKey(date)}: ${c.fullName} was marked ${STATUS_META[c.status as keyof typeof STATUS_META]?.label ?? c.status}.`,
      link: "/me",
    });
  }

  return ok({ ok: true, created, updated, unchanged, saved: created + updated });
});
