import type {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  Person,
  Prisma,
} from "@prisma/client";
import { prisma } from "./prisma";
import type { OrgSettings } from "./org-settings";
import type { WorkConfig } from "./org-presets";
import { haversineMeters, isValidCoord, type GeoPoint } from "./geo";
import { addDays, dateKey, dateRange, minutesSinceMidnight, timeToMinutes, todayDateOnly } from "./utils";
import { notifyPerson } from "./notifications";

// ─── Status metadata ────────────────────────────────────────────────────────

export const STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: string; chip: string; dot: string }
> = {
  PRESENT: {
    label: "Present",
    short: "P",
    chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    dot: "#10b981",
  },
  ABSENT: {
    label: "Absent",
    short: "A",
    chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    dot: "#f43f5e",
  },
  LATE: {
    label: "Late",
    short: "L",
    chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    dot: "#f59e0b",
  },
  HALF_DAY: {
    label: "Half day",
    short: "H",
    chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    dot: "#0ea5e9",
  },
  ON_LEAVE: {
    label: "On leave",
    short: "LV",
    chip: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
    dot: "#64748b",
  },
  EXCUSED: {
    label: "Excused",
    short: "E",
    chip: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30",
    dot: "#14b8a6",
  },
  REMOTE: {
    label: "Remote / WFH",
    short: "R",
    chip: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
    dot: "#06b6d4",
  },
};

export const METHOD_LABELS: Record<AttendanceMethod, string> = {
  MANUAL: "Manual",
  QR: "QR code",
  PIN: "PIN",
  SELF: "Self check-in",
  BIOMETRIC: "Biometric device",
  LOCATION: "Location",
  IMPORT: "Import",
  SYSTEM: "System",
};

export const ATTENDED_STATUSES: AttendanceStatus[] = ["PRESENT", "LATE", "REMOTE", "HALF_DAY"];
export const WORKED_STATUSES: AttendanceStatus[] = ["PRESENT", "LATE", "REMOTE", "HALF_DAY"];

export interface StatusCounts {
  present: number;
  absent: number;
  late: number;
  halfDay: number;
  onLeave: number;
  excused: number;
  remote: number;
  total: number;
}

export function emptyCounts(): StatusCounts {
  return { present: 0, absent: 0, late: 0, halfDay: 0, onLeave: 0, excused: 0, remote: 0, total: 0 };
}

export function addToCounts(counts: StatusCounts, status: AttendanceStatus, n = 1) {
  counts.total += n;
  switch (status) {
    case "PRESENT":
      counts.present += n;
      break;
    case "ABSENT":
      counts.absent += n;
      break;
    case "LATE":
      counts.late += n;
      break;
    case "HALF_DAY":
      counts.halfDay += n;
      break;
    case "ON_LEAVE":
      counts.onLeave += n;
      break;
    case "EXCUSED":
      counts.excused += n;
      break;
    case "REMOTE":
      counts.remote += n;
      break;
  }
}

/** Attended days (half day = 0.5) and the attendance percentage. Leave/excused are not penalised. */
export function attendanceScore(c: StatusCounts): { attended: number; countable: number; rate: number } {
  const attended = c.present + c.late + c.remote + c.halfDay * 0.5;
  const countable = c.present + c.late + c.remote + c.halfDay + c.absent;
  return { attended, countable, rate: countable > 0 ? Math.round((attended / countable) * 1000) / 10 : 0 };
}

// ─── Sessions ───────────────────────────────────────────────────────────────

/** Get (or create) the single daily register session for an organization and date. */
export async function ensureDailySession(
  orgId: string,
  date: Date,
  opts?: { allowSelf?: boolean; createdById?: string | null },
): Promise<AttendanceSession> {
  const existing = await prisma.attendanceSession.findFirst({
    where: { orgId, kind: "DAILY", date, groupId: null },
  });
  if (existing) return existing;
  try {
    return await prisma.attendanceSession.create({
      data: {
        orgId,
        name: `Daily register · ${dateKey(date)}`,
        kind: "DAILY",
        date,
        groupId: null,
        allowSelf: opts?.allowSelf ?? true,
        allowPin: false,
        allowQr: false,
        createdById: opts?.createdById ?? null,
      },
    });
  } catch {
    // Concurrent create: read again.
    const again = await prisma.attendanceSession.findFirst({ where: { orgId, kind: "DAILY", date, groupId: null } });
    if (again) return again;
    throw new Error("Could not create daily attendance session");
  }
}

// ─── Shift / work schedule resolution ───────────────────────────────────────

export interface ResolvedSchedule {
  start: string;
  end: string;
  breakMinutes: number;
  graceMinutes: number;
  overtimeThresholdMinutes: number;
  shiftId?: string;
  shiftName?: string;
}

export async function resolveSchedule(
  orgId: string,
  personId: string | null,
  date: Date,
  settings: OrgSettings,
): Promise<ResolvedSchedule> {
  if (personId) {
    const weekday = date.getUTCDay();
    const assignment = await prisma.shiftAssignment.findFirst({
      where: {
        orgId,
        personId,
        startDate: { lte: date },
        OR: [{ endDate: null }, { endDate: { gte: date } }],
      },
      include: { shift: true },
      orderBy: { startDate: "desc" },
    });
    if (assignment) {
      const days = assignment.daysOfWeek.length ? assignment.daysOfWeek : assignment.shift.workDays;
      if (days.includes(weekday) && assignment.shift.isActive) {
        const s = assignment.shift;
        return {
          start: s.startTime,
          end: s.endTime,
          breakMinutes: s.breakMinutes,
          graceMinutes: s.graceMinutes,
          overtimeThresholdMinutes: Math.max(0, scheduledMinutes(s.startTime, s.endTime) - s.breakMinutes),
          shiftId: s.id,
          shiftName: s.name,
        };
      }
    }
  }
  const w: WorkConfig = settings.workingHours;
  return {
    start: w.start,
    end: w.end,
    breakMinutes: w.breakMinutes,
    graceMinutes: w.graceMinutes,
    overtimeThresholdMinutes: w.overtimeThresholdMinutes,
  };
}

export function scheduledMinutes(start: string, end: string): number {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  return e > s ? e - s : e + 1440 - s;
}

// ─── Work metrics ───────────────────────────────────────────────────────────

export interface WorkMetrics {
  workedMinutes: number | null;
  overtimeMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  isLate: boolean;
}

export function computeWorkMetrics(input: {
  checkInAt: Date | null;
  checkOutAt: Date | null;
  breakMinutes: number;
  schedule: Pick<ResolvedSchedule, "start" | "end" | "breakMinutes" | "graceMinutes">;
  overtimeThresholdMinutes?: number;
}): WorkMetrics {
  const { checkInAt, checkOutAt, schedule } = input;
  const start = timeToMinutes(schedule.start);
  const end = timeToMinutes(schedule.end);
  const overnight = end <= start;
  const standardDuration = scheduledMinutes(schedule.start, schedule.end);

  if (!checkInAt) {
    return { workedMinutes: null, overtimeMinutes: 0, lateMinutes: 0, earlyLeaveMinutes: 0, isLate: false };
  }

  let inMin = minutesSinceMidnight(checkInAt) + checkInAt.getSeconds() / 60;
  if (overnight && inMin < end) inMin += 1440;

  const lateRaw = inMin - start;
  const isLate = lateRaw > schedule.graceMinutes;
  const lateMinutes = isLate ? Math.round(lateRaw) : 0;

  let workedMinutes: number | null = null;
  let overtimeMinutes = 0;
  let earlyLeaveMinutes = 0;

  if (checkOutAt) {
    let outMin = minutesSinceMidnight(checkOutAt) + checkOutAt.getSeconds() / 60;
    if (outMin < inMin) outMin += 1440; // crossed midnight
    const breakMinutes = Math.max(0, input.breakMinutes || 0);
    workedMinutes = Math.max(0, Math.round(outMin - inMin - breakMinutes));
    const threshold = input.overtimeThresholdMinutes ?? Math.max(0, standardDuration - schedule.breakMinutes);
    overtimeMinutes = Math.max(0, workedMinutes - threshold);
    const scheduledEnd = overnight ? end + 1440 : end;
    if (outMin < scheduledEnd) {
      earlyLeaveMinutes = Math.min(Math.round(scheduledEnd - outMin), standardDuration);
    }
  }

  return { workedMinutes, overtimeMinutes, lateMinutes, earlyLeaveMinutes, isLate };
}

export function recomputeRecordData(
  record: Pick<AttendanceRecord, "checkInAt" | "checkOutAt" | "breakMinutes">,
  schedule: ResolvedSchedule,
) {
  const m = computeWorkMetrics({
    checkInAt: record.checkInAt,
    checkOutAt: record.checkOutAt,
    breakMinutes: record.breakMinutes,
    schedule,
    overtimeThresholdMinutes: schedule.overtimeThresholdMinutes,
  });
  return {
    workedMinutes: m.workedMinutes,
    overtimeMinutes: m.overtimeMinutes,
    lateMinutes: m.lateMinutes,
    earlyLeaveMinutes: m.earlyLeaveMinutes,
  };
}

// ─── Geofence check ─────────────────────────────────────────────────────────

export function checkGeofence(
  settings: OrgSettings,
  coords: { lat?: number | null; lng?: number | null } | undefined,
  fence?: { lat?: number | null; lng?: number | null; radiusMeters?: number | null } | null,
): { ok: boolean; message?: string } {
  const orgFence = settings.geofence;
  const activeFence =
    fence && isValidCoord(fence.lat, fence.lng)
      ? { lat: fence.lat as number, lng: fence.lng as number, radiusMeters: fence.radiusMeters ?? orgFence.radiusMeters }
      : orgFence.enabled && isValidCoord(orgFence.lat, orgFence.lng)
        ? { lat: orgFence.lat as number, lng: orgFence.lng as number, radiusMeters: orgFence.radiusMeters }
        : null;

  if (!activeFence) return { ok: true };

  const lat = coords?.lat;
  const lng = coords?.lng;
  if (!isValidCoord(lat, lng)) {
    return { ok: false, message: "Location access is required to check in. Please allow location and try again." };
  }
  const distance = haversineMeters({ lat: lat as number, lng: lng as number }, activeFence as GeoPoint);
  if (distance > activeFence.radiusMeters) {
    return {
      ok: false,
      message: `You are about ${Math.round(distance)} m away from the allowed area (${activeFence.radiusMeters} m). Move closer and try again.`,
    };
  }
  return { ok: true };
}

// ─── Check-in / check-out engine ────────────────────────────────────────────

export class AttendanceRuleError extends Error {
  constructor(
    message: string,
    public code: "ALREADY_CHECKED_IN" | "NOT_CHECKED_IN" | "ALREADY_CHECKED_OUT" | "SESSION_CLOSED" | "GEOFENCE" | "INACTIVE",
  ) {
    super(message);
    this.name = "AttendanceRuleError";
  }
}

function localDateTimeOn(date: Date, at: Date): Date {
  // Combine the calendar date (UTC stored) with wall-clock time of `at`.
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    at.getHours(),
    at.getMinutes(),
    at.getSeconds(),
    at.getMilliseconds(),
  );
}

export interface CheckInInput {
  orgId: string;
  settings: OrgSettings;
  person: Pick<Person, "id" | "fullName" | "status" | "code">;
  session: AttendanceSession;
  method: AttendanceMethod;
  at?: Date;
  lat?: number | null;
  lng?: number | null;
  isRemote?: boolean;
  note?: string;
  markedById?: string | null;
}

/**
 * Record a check-in for a person in a session. Prevents duplicate check-ins.
 * Late status is derived from the session start (if set) or the person's schedule.
 */
export async function checkInPerson(input: CheckInInput): Promise<AttendanceRecord> {
  const { orgId, settings, person, session } = input;
  if (person.status !== "ACTIVE") throw new AttendanceRuleError("Your profile is inactive. Contact your administrator.", "INACTIVE");
  if (session.status === "CLOSED") throw new AttendanceRuleError("This attendance session is closed.", "SESSION_CLOSED");

  const at = input.at ?? new Date();
  const date = session.date;

  const existing = await prisma.attendanceRecord.findUnique({
    where: { sessionId_personId: { sessionId: session.id, personId: person.id } },
    include: { breaks: true },
  });

  if (existing && (existing.checkInAt || existing.method !== "MANUAL")) {
    throw new AttendanceRuleError("You have already checked in for this session.", "ALREADY_CHECKED_IN");
  }

  const schedule = await resolveSchedule(orgId, person.id, date, settings);
  const effective = session.startTime
    ? { ...schedule, start: session.startTime, end: session.endTime || schedule.end }
    : schedule;

  const checkInAt = localDateTimeOn(date, at);
  const metrics = computeWorkMetrics({ checkInAt, checkOutAt: null, breakMinutes: 0, schedule: effective });

  const status: AttendanceStatus = effective && metrics.isLate
    ? "LATE"
    : input.isRemote
      ? "REMOTE"
      : "PRESENT";

  const lateAfter = session.lateAfter && session.lateAfter.trim();
  let finalStatus = status;
  let lateMinutes = metrics.lateMinutes;
  if (lateAfter) {
    const lateAt = timeToMinutes(lateAfter);
    const arrival = minutesSinceMidnight(at);
    if (arrival > lateAt) {
      finalStatus = "LATE";
      lateMinutes = Math.max(1, arrival - timeToMinutes(effective.start));
    }
  }

  const data = {
    status: finalStatus,
    method: input.method,
    checkInAt,
    isRemote: Boolean(input.isRemote),
    checkInLat: input.lat ?? null,
    checkInLng: input.lng ?? null,
    lateMinutes,
    note: input.note ?? existing?.note ?? null,
    markedById: input.markedById ?? null,
  };

  const record = existing
    ? await prisma.attendanceRecord.update({ where: { id: existing.id }, data })
    : await prisma.attendanceRecord.create({
        data: { orgId, sessionId: session.id, personId: person.id, date, ...data },
      });

  await notifyPerson(person.id, {
    orgId,
    type: "CHECK_IN",
    title: "Check-in successful",
    body: `${person.fullName} checked in at ${checkInAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}${finalStatus === "LATE" ? " (late)" : ""}.`,
    link: "/me",
  });

  return record;
}

/** Find the person's open attendance record for today (checked in, not checked out). */
export async function findOpenRecord(orgId: string, personId: string): Promise<AttendanceRecord | null> {
  const today = todayDateOnly();
  return prisma.attendanceRecord.findFirst({
    where: {
      orgId,
      personId,
      date: today,
      checkInAt: { not: null },
      checkOutAt: null,
      status: { in: ["PRESENT", "LATE", "REMOTE", "HALF_DAY"] },
    },
    orderBy: { checkInAt: "desc" },
  });
}

export async function checkOutPerson(opts: {
  orgId: string;
  settings: OrgSettings;
  person: Pick<Person, "id" | "fullName">;
  at?: Date;
  lat?: number | null;
  lng?: number | null;
  breakMinutes?: number;
}): Promise<AttendanceRecord> {
  const { orgId, settings, person } = opts;
  const record = await findOpenRecord(orgId, person.id);
  if (!record) throw new AttendanceRuleError("You are not checked in right now.", "NOT_CHECKED_IN");
  if (record.checkOutAt) throw new AttendanceRuleError("You have already checked out.", "ALREADY_CHECKED_OUT");

  const at = opts.at ?? new Date();
  const openBreak = await prisma.attendanceBreak.findFirst({ where: { recordId: record.id, endedAt: null } });
  if (openBreak) {
    await prisma.attendanceBreak.update({ where: { id: openBreak.id }, data: { endedAt: at } });
  }
  const breakMinutes = Math.max(0, opts.breakMinutes ?? record.breakMinutes);
  const schedule = await resolveSchedule(orgId, person.id, record.date, settings);
  const metrics = computeWorkMetrics({
    checkInAt: record.checkInAt,
    checkOutAt: at,
    breakMinutes,
    schedule,
    overtimeThresholdMinutes: schedule.overtimeThresholdMinutes,
  });

  const updated = await prisma.attendanceRecord.update({
    where: { id: record.id },
    data: {
      checkOutAt: at,
      breakMinutes,
      workedMinutes: metrics.workedMinutes,
      overtimeMinutes: metrics.overtimeMinutes,
      earlyLeaveMinutes: metrics.earlyLeaveMinutes,
      checkOutLat: opts.lat ?? null,
      checkOutLng: opts.lng ?? null,
    },
  });

  await notifyPerson(person.id, {
    orgId,
    type: "CHECK_OUT",
    title: "Check-out recorded",
    body: `${person.fullName} checked out. Worked ${(metrics.workedMinutes ?? 0) / 60 < 1 ? `${metrics.workedMinutes ?? 0}m` : `${((metrics.workedMinutes ?? 0) / 60).toFixed(1)}h`}.`,
    link: "/me",
  });

  return updated;
}

export async function startBreak(orgId: string, personId: string): Promise<AttendanceRecord> {
  const record = await findOpenRecord(orgId, personId);
  if (!record) throw new AttendanceRuleError("Check in before starting a break.", "NOT_CHECKED_IN");
  const open = await prisma.attendanceBreak.findFirst({ where: { recordId: record.id, endedAt: null } });
  if (open) return record;
  await prisma.attendanceBreak.create({ data: { recordId: record.id } });
  return record;
}

export async function endBreak(orgId: string, personId: string): Promise<AttendanceRecord> {
  const record = await findOpenRecord(orgId, personId);
  if (!record) throw new AttendanceRuleError("Check in before ending a break.", "NOT_CHECKED_IN");
  const open = await prisma.attendanceBreak.findFirst({ where: { recordId: record.id, endedAt: null } });
  if (!open) return record;
  const now = new Date();
  await prisma.attendanceBreak.update({ where: { id: open.id }, data: { endedAt: now } });
  const added = Math.max(1, Math.round((now.getTime() - open.startedAt.getTime()) / 60000));
  return prisma.attendanceRecord.update({
    where: { id: record.id },
    data: { breakMinutes: record.breakMinutes + added },
  });
}

// ─── Leave ↔ attendance sync ────────────────────────────────────────────────

export async function applyApprovedLeaveToAttendance(opts: {
  orgId: string;
  personId: string;
  startDate: Date;
  endDate: Date;
  markedById?: string | null;
  leaveLabel?: string;
}) {
  for (const d of dateRange(opts.startDate, opts.endDate)) {
    const session = await ensureDailySession(opts.orgId, d);
    await prisma.attendanceRecord.upsert({
      where: { sessionId_personId: { sessionId: session.id, personId: opts.personId } },
      create: {
        orgId: opts.orgId,
        sessionId: session.id,
        personId: opts.personId,
        date: d,
        status: "ON_LEAVE",
        method: "SYSTEM",
        note: opts.leaveLabel ?? "Approved leave",
        markedById: opts.markedById ?? null,
      },
      update: {
        status: "ON_LEAVE",
        method: "SYSTEM",
        note: opts.leaveLabel ?? "Approved leave",
        markedById: opts.markedById ?? null,
      },
    });
  }
}

export async function reverseApprovedLeaveFromAttendance(orgId: string, personId: string, startDate: Date, endDate: Date) {
  await prisma.attendanceRecord.deleteMany({
    where: {
      orgId,
      personId,
      date: { gte: startDate, lte: endDate },
      status: "ON_LEAVE",
      method: "SYSTEM",
      session: { kind: "DAILY" },
    },
  });
}

// ─── Queries used by several pages ──────────────────────────────────────────

/** All records for an org on a single date, keyed by personId. */
export async function getDayRecords(orgId: string, date: Date) {
  const session = await prisma.attendanceSession.findFirst({ where: { orgId, kind: "DAILY", date, groupId: null } });
  if (!session) return { session: null, records: [] as AttendanceRecord[] };
  const records = await prisma.attendanceRecord.findMany({
    where: { orgId, date, OR: [{ sessionId: session.id }, { session: { kind: { not: "DAILY" } } }] },
    orderBy: { createdAt: "asc" },
  });
  return { session, records };
}

export type Tx = Prisma.TransactionClient;
