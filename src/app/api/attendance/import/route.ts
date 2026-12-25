import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { parseSpreadsheet } from "@/lib/import-export";
import { computeWorkMetrics, ensureDailySession, resolveSchedule } from "@/lib/attendance";
import { audit } from "@/lib/audit";
import { dateKey, localDateKey, todayDateOnly, toDateOnly } from "@/lib/utils";

const STATUS_ALIASES: Record<string, AttendanceStatus> = {
  PRESENT: "PRESENT", P: "PRESENT", "1": "PRESENT",
  ABSENT: "ABSENT", A: "ABSENT", "0": "ABSENT",
  LATE: "LATE", L: "LATE",
  HALF_DAY: "HALF_DAY", HALFDAY: "HALF_DAY", HALF: "HALF_DAY", H: "HALF_DAY",
  ON_LEAVE: "ON_LEAVE", LEAVE: "ON_LEAVE", LV: "ON_LEAVE",
  EXCUSED: "EXCUSED", E: "EXCUSED",
  REMOTE: "REMOTE", WFH: "REMOTE", R: "REMOTE",
};

function parseImportDate(value: string): Date | null {
  const v = value.trim();
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  m = v.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  return null;
}

function parseTime(value: string): { h: number; m: number } | null {
  const v = value.trim();
  if (!v) return null;
  const m = v.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s?([AaPp][Mm])?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3]) {
    const pm = m[3].toLowerCase() === "pm";
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h > 23 || min > 59) return null;
  return { h, m: min };
}

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("attendance.mark", { feature: "attendance_import" });
  const info = await clientInfo();

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const mode = String(form?.get("mode") ?? "skip") === "update" ? "update" : "skip";
  if (!file || typeof file === "string") throw new ApiError(400, "Choose a CSV or Excel file to upload.");
  if (file.size > 5 * 1024 * 1024) throw new ApiError(400, "File is too large. The maximum size is 5 MB.");

  let sheet;
  try {
    sheet = await parseSpreadsheet(file.name, Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    throw new ApiError(400, e instanceof Error ? e.message : "Could not read the file.");
  }
  if (!sheet.rows.length) throw new ApiError(400, "No data rows found. The first row must contain column headers.");
  if (sheet.rows.length > 5000) throw new ApiError(400, "Too many rows in one import (max 5000).");

  const people = await prisma.person.findMany({ where: { orgId: ctx.org.id }, select: { id: true, code: true, fullName: true } });
  const personByCode = new Map(people.map((p) => [p.code.toUpperCase(), p]));
  const today = todayDateOnly();
  const errors: { row: number; message: string }[] = [];
  const sessionCache = new Map<string, string>(); // dateKey -> sessionId

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const seen = new Set<string>();

  for (let i = 0; i < sheet.rows.length; i++) {
    const r = sheet.rows[i];
    const row = i + 2;

    const dateRaw = (r.date || r.attendance_date || r.day || "").trim();
    const date = parseImportDate(dateRaw);
    if (!date) {
      errors.push({ row, message: `Invalid or missing date "${dateRaw}" (use YYYY-MM-DD).` });
      skipped++;
      continue;
    }
    if (date.getTime() > today.getTime() && !ctx.settings.attendance.allowFutureDates) {
      errors.push({ row, message: `${dateKey(date)} is in the future. Future attendance is turned off.` });
      skipped++;
      continue;
    }
    const daysAgo = Math.round((today.getTime() - date.getTime()) / 86400000);
    if (daysAgo > 0 && !ctx.can("attendance.edit")) {
      errors.push({ row, message: `${dateKey(date)} is in the past. You need the edit permission to import past attendance.` });
      skipped++;
      continue;
    }
    if (daysAgo > ctx.settings.attendance.allowEditDays && !ctx.can("org.manage")) {
      errors.push({ row, message: `${dateKey(date)} is older than the ${ctx.settings.attendance.allowEditDays}-day edit window.` });
      skipped++;
      continue;
    }

    const codeRaw = (r.person_code || r.code || r.id || r.employee_id || r.student_id || "").trim().toUpperCase();
    const person = personByCode.get(codeRaw);
    if (!person) {
      errors.push({ row, message: `Unknown person ID "${codeRaw || "(empty)"}".` });
      skipped++;
      continue;
    }

    const statusRaw = (r.status || "PRESENT").trim().toUpperCase().replace(/\s+/g, "_");
    const status = STATUS_ALIASES[statusRaw];
    if (!status) {
      errors.push({ row, message: `Unknown status "${r.status}". Use PRESENT, ABSENT, LATE, HALF_DAY, ON_LEAVE, EXCUSED or REMOTE.` });
      skipped++;
      continue;
    }

    const inRaw = (r.check_in || r.checkin || r.in_time || r.time_in || "").trim();
    const outRaw = (r.check_out || r.checkout || r.out_time || r.time_out || "").trim();
    const inTime = parseTime(inRaw);
    const outTime = parseTime(outRaw);
    if (inRaw && !inTime) {
      errors.push({ row, message: `Invalid check-in time "${inRaw}" (use HH:mm).` });
      skipped++;
      continue;
    }
    if (outRaw && !outTime) {
      errors.push({ row, message: `Invalid check-out time "${outRaw}" (use HH:mm).` });
      skipped++;
      continue;
    }

    const dedupeKey = `${dateKey(date)}|${person.id}`;
    if (mode === "skip" && seen.has(dedupeKey)) {
      errors.push({ row, message: `Duplicate row for ${person.code} on ${dateKey(date)} in this file.` });
      skipped++;
      continue;
    }
    seen.add(dedupeKey);

    const dk = dateKey(date);
    let sessionId = sessionCache.get(dk);
    if (!sessionId) {
      const session = await ensureDailySession(ctx.org.id, date, { createdById: ctx.user.id });
      sessionId = session.id;
      sessionCache.set(dk, sessionId);
    }

    const existing = await prisma.attendanceRecord.findUnique({
      where: { sessionId_personId: { sessionId, personId: person.id } },
    });
    if (existing && mode === "skip") {
      errors.push({ row, message: `Attendance already exists for ${person.code} on ${dk}. Use "Update existing" to overwrite.` });
      skipped++;
      continue;
    }

    const toTs = (t: { h: number; m: number } | null) =>
      t ? new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), t.h, t.m, 0, 0) : null;
    const checkInAt = toTs(inTime);
    const checkOutAt = toTs(outTime);
    if (checkInAt && checkOutAt && checkOutAt.getTime() <= checkInAt.getTime()) {
      // Overnight shift: move check-out to the next day.
      checkOutAt.setDate(checkOutAt.getDate() + 1);
    }
    const schedule = await resolveSchedule(ctx.org.id, person.id, date, ctx.settings);
    const breakMinutes = checkInAt && checkOutAt ? existing?.breakMinutes ?? schedule.breakMinutes : existing?.breakMinutes ?? 0;
    const metrics = computeWorkMetrics({
      checkInAt,
      checkOutAt,
      breakMinutes,
      schedule,
      overtimeThresholdMinutes: schedule.overtimeThresholdMinutes,
    });
    const note = (r.note || r.remarks || "").trim() || null;
    const clears = ["ABSENT", "ON_LEAVE", "EXCUSED"].includes(status) && !checkInAt;

    const data = {
      status,
      method: "IMPORT" as const,
      checkInAt,
      checkOutAt,
      breakMinutes,
      workedMinutes: metrics.workedMinutes,
      overtimeMinutes: metrics.overtimeMinutes,
      lateMinutes: metrics.lateMinutes,
      earlyLeaveMinutes: metrics.earlyLeaveMinutes,
      note,
      markedById: ctx.user.id,
      ...(clears ? { checkInAt: null, checkOutAt: null, workedMinutes: null, overtimeMinutes: 0, lateMinutes: 0, earlyLeaveMinutes: 0 } : {}),
    };

    if (existing) {
      await prisma.attendanceRecord.update({ where: { id: existing.id }, data });
      updated++;
    } else {
      await prisma.attendanceRecord.create({ data: { orgId: ctx.org.id, sessionId, personId: person.id, date, ...data } });
      created++;
    }
  }

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "attendance.imported",
    entity: "AttendanceRecord",
    meta: { file: file.name, mode, created, updated, skipped, today: localDateKey() },
    ip: info.ip,
  });

  return ok({ ok: true, created, updated, skipped, totalRows: sheet.rows.length, errors: errors.slice(0, 100) });
});
