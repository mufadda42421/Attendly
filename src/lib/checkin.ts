import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { hashPassword, verifyPassword } from "./auth";
import { parseSettings } from "./org-settings";
import type { OrgContext } from "./org";
import {
  AttendanceRuleError,
  checkGeofence,
  checkInPerson,
  checkOutPerson,
  endBreak,
  ensureDailySession,
  findOpenRecord,
  resolveSchedule,
  startBreak,
} from "./attendance";
import { dateKey, todayDateOnly } from "./utils";

export interface CheckinResult {
  ok: true;
  orgId: string;
  personName: string;
  personCode: string;
  status: string;
  method: string;
  sessionName: string;
  time: string;
}

function normalizeCode(code: string) {
  return code.trim().toUpperCase();
}

export async function getQrSessionTarget(token: string) {
  const session = await prisma.attendanceSession.findUnique({
    where: { qrToken: token },
    include: { org: true, group: { select: { name: true } } },
  });
  if (!session) return null;
  const settings = parseSettings(session.org);
  const expired = Boolean(session.qrExpiresAt && session.qrExpiresAt.getTime() < Date.now());
  return {
    orgId: session.orgId,
    orgName: session.org.name,
    orgSlug: session.org.slug,
    orgStatus: session.org.status,
    sessionName: session.name,
    groupName: session.group?.name ?? null,
    date: dateKey(session.date),
    kind: session.kind,
    allowQr: session.allowQr,
    allowPin: session.allowPin,
    allowLocation: session.allowLocation,
    geofenceEnabled: Boolean(settings.geofence.enabled || (session.latitude != null && session.longitude != null)),
    radiusMeters: session.radiusMeters ?? settings.geofence.radiusMeters,
    expired,
    closed: session.status === "CLOSED",
    organization: session.org,
    session,
  };
}

/** Public QR check-in: validate token, person code, session window and optional geofence. */
export async function qrCheckin(input: {
  token: string;
  personCode: string;
  lat?: number | null;
  lng?: number | null;
}): Promise<CheckinResult> {
  const target = await getQrSessionTarget(input.token);
  if (!target) throw new AttendanceRuleError("This QR code is not valid.", "SESSION_CLOSED");
  if (target.orgStatus !== "ACTIVE") throw new AttendanceRuleError("This organization is currently suspended.", "SESSION_CLOSED");
  if (!target.allowQr) throw new AttendanceRuleError("QR check-in is turned off for this session.", "SESSION_CLOSED");
  if (target.closed) throw new AttendanceRuleError("This attendance session is closed.", "SESSION_CLOSED");
  if (target.expired) throw new AttendanceRuleError("This QR code has expired. Ask for a new code.", "SESSION_CLOSED");

  const settings = parseSettings(target.organization);
  const person = await prisma.person.findFirst({
    where: { orgId: target.orgId, code: { equals: normalizeCode(input.personCode), mode: "insensitive" } },
  });
  if (!person) throw new AttendanceRuleError("No person found with that ID in this organization.", "INACTIVE");

  if (target.allowLocation || settings.geofence.enabled) {
    const fence = target.allowLocation
      ? { lat: target.session.latitude ?? settings.geofence.lat, lng: target.session.longitude ?? settings.geofence.lng, radiusMeters: target.session.radiusMeters ?? settings.geofence.radiusMeters }
      : null;
    const geo = checkGeofence(settings, { lat: input.lat, lng: input.lng }, fence);
    if (!geo.ok) throw new AttendanceRuleError(geo.message ?? "Outside the allowed area.", "GEOFENCE");
  }

  const record = await checkInPerson({
    orgId: target.orgId,
    settings,
    person,
    session: target.session,
    method: "QR",
    lat: input.lat ?? null,
    lng: input.lng ?? null,
  });

  return {
    ok: true,
    orgId: target.orgId,
    personName: person.fullName,
    personCode: person.code,
    status: record.status,
    method: record.method,
    sessionName: target.sessionName,
    time: (record.checkInAt ?? new Date()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
  };
}

/** Public PIN check-in at a kiosk: organization slug + person code + personal PIN. */
export async function pinCheckin(input: {
  orgSlug: string;
  personCode: string;
  pin: string;
  lat?: number | null;
  lng?: number | null;
}): Promise<CheckinResult> {
  const org = await prisma.organization.findUnique({ where: { slug: input.orgSlug.toLowerCase() } });
  if (!org) throw new AttendanceRuleError("Organization not found.", "INACTIVE");
  if (org.status !== "ACTIVE") throw new AttendanceRuleError("This organization is currently suspended.", "INACTIVE");
  const settings = parseSettings(org);

  const person = await prisma.person.findFirst({
    where: { orgId: org.id, code: { equals: normalizeCode(input.personCode), mode: "insensitive" } },
  });
  // Use the same message for unknown ID and wrong PIN to avoid leaking which IDs exist.
  if (!person || !person.pinHash) throw new AttendanceRuleError("Invalid ID or PIN. Ask your administrator to set your attendance PIN.", "INACTIVE");
  const valid = await verifyPassword(input.pin, person.pinHash);
  if (!valid) throw new AttendanceRuleError("Invalid ID or PIN. Please try again.", "INACTIVE");

  const geo = checkGeofence(settings, { lat: input.lat, lng: input.lng });
  if (!geo.ok) throw new AttendanceRuleError(geo.message ?? "Outside the allowed area.", "GEOFENCE");

  const today = todayDateOnly();
  const session = await ensureDailySession(org.id, today);
  const record = await checkInPerson({
    orgId: org.id,
    settings,
    person,
    session,
    method: "PIN",
    lat: input.lat ?? null,
    lng: input.lng ?? null,
  });

  return {
    ok: true,
    orgId: org.id,
    personName: person.fullName,
    personCode: person.code,
    status: record.status,
    method: record.method,
    sessionName: "Daily attendance",
    time: (record.checkInAt ?? new Date()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
  };
}

export async function setPersonPin(orgId: string, personId: string, pin: string | null) {
  const pinHash = pin ? await hashPassword(pin) : null;
  const person = await prisma.person.findFirst({ where: { id: personId, orgId } });
  if (!person) throw new Error("Person not found");
  return prisma.person.update({ where: { id: personId }, data: { pinHash } });
}

// ─── Self-service state & actions ───────────────────────────────────────────

export interface MyAttendanceState {
  personId: string | null;
  personName: string | null;
  personCode: string | null;
  date: string;
  record: {
    id: string;
    status: string;
    method: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    breakMinutes: number;
    workedMinutes: number | null;
    overtimeMinutes: number;
    lateMinutes: number;
    isRemote: boolean;
  } | null;
  onBreak: boolean;
  breakStartedAt: string | null;
  schedule: { start: string; end: string; breakMinutes: number; graceMinutes: number; shiftName?: string } | null;
  geofence: { enabled: boolean; lat: number | null; lng: number | null; radiusMeters: number };
  canSelfCheckIn: boolean;
  canRemote: boolean;
  history: {
    id: string;
    date: string;
    status: string;
    method: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    workedMinutes: number | null;
    overtimeMinutes: number;
    lateMinutes: number;
  }[];
  stats: { recorded: number; present: number; late: number; absent: number; onLeave: number; rate: number };
}

export async function getMyAttendanceState(ctx: OrgContext, personIdOverride?: string | null): Promise<MyAttendanceState> {
  const personId = personIdOverride ?? ctx.personId;
  const today = todayDateOnly();
  const base: MyAttendanceState = {
    personId: null,
    personName: null,
    personCode: null,
    date: dateKey(today),
    record: null,
    onBreak: false,
    breakStartedAt: null,
    schedule: null,
    geofence: { ...ctx.settings.geofence },
    canSelfCheckIn: ctx.hasFeature("self_service"),
    canRemote: ctx.hasFeature("remote_work"),
    history: [],
    stats: { recorded: 0, present: 0, late: 0, absent: 0, onLeave: 0, rate: 0 },
  };
  if (!personId) return base;
  const person = await prisma.person.findFirst({ where: { id: personId, orgId: ctx.org.id } });
  if (!person) return base;

  const schedule = await resolveSchedule(ctx.org.id, person.id, today, ctx.settings);
  const record = await prisma.attendanceRecord.findFirst({
    where: { orgId: ctx.org.id, personId: person.id, date: today, session: { kind: "DAILY" } },
    include: { breaks: { orderBy: { startedAt: "desc" } } },
  });
  const openBreak = record?.breaks.find((b) => !b.endedAt) ?? null;

  const historyRecords = await prisma.attendanceRecord.findMany({
    where: { orgId: ctx.org.id, personId: person.id, session: { kind: "DAILY" } },
    orderBy: { date: "desc" },
    take: 30,
  });
  const stats = { recorded: 0, present: 0, late: 0, absent: 0, onLeave: 0, rate: 0 };
  let countable = 0;
  let attended = 0;
  for (const r of historyRecords) {
    stats.recorded++;
    if (r.status === "PRESENT" || r.status === "REMOTE") { stats.present++; countable++; attended++; }
    else if (r.status === "LATE") { stats.present++; stats.late++; countable++; attended++; }
    else if (r.status === "HALF_DAY") { stats.present++; countable++; attended += 0.5; }
    else if (r.status === "ABSENT") { stats.absent++; countable++; }
    else if (r.status === "ON_LEAVE") stats.onLeave++;
  }
  stats.rate = countable ? Math.round((attended / countable) * 1000) / 10 : 0;

  return {
    ...base,
    personId: person.id,
    personName: person.fullName,
    personCode: person.code,
    record: record
      ? {
          id: record.id,
          status: record.status,
          method: record.method,
          checkInAt: record.checkInAt?.toISOString() ?? null,
          checkOutAt: record.checkOutAt?.toISOString() ?? null,
          breakMinutes: record.breakMinutes,
          workedMinutes: record.workedMinutes,
          overtimeMinutes: record.overtimeMinutes,
          lateMinutes: record.lateMinutes,
          isRemote: record.isRemote,
        }
      : null,
    onBreak: Boolean(openBreak),
    breakStartedAt: openBreak?.startedAt.toISOString() ?? null,
    schedule: { start: schedule.start, end: schedule.end, breakMinutes: schedule.breakMinutes, graceMinutes: schedule.graceMinutes, shiftName: schedule.shiftName },
    history: historyRecords.map((r) => ({
      id: r.id,
      date: dateKey(r.date),
      status: r.status,
      method: r.method,
      checkInAt: r.checkInAt?.toISOString() ?? null,
      checkOutAt: r.checkOutAt?.toISOString() ?? null,
      workedMinutes: r.workedMinutes,
      overtimeMinutes: r.overtimeMinutes,
      lateMinutes: r.lateMinutes,
    })),
  };
}

/** Self-service check-in / check-out / breaks for the signed-in person. */
export async function selfAttendanceAction(
  ctx: OrgContext,
  input: { action: "in" | "out" | "break_start" | "break_end"; wfh?: boolean; lat?: number | null; lng?: number | null },
  personIdOverride?: string | null,
) {
  const personId = personIdOverride ?? ctx.personId;
  if (!personId) throw new AttendanceRuleError("Your login is not linked to a person profile. Ask your administrator to link it.", "INACTIVE");
  const person = await prisma.person.findFirst({ where: { id: personId, orgId: ctx.org.id } });
  if (!person) throw new AttendanceRuleError("Person profile not found.", "INACTIVE");

  if (input.action === "in") {
    if (!ctx.hasFeature("self_service")) throw new AttendanceRuleError("Self check-in is not enabled for this organization.", "SESSION_CLOSED");
    const wfh = Boolean(input.wfh);
    if (wfh && !ctx.hasFeature("remote_work")) throw new AttendanceRuleError("Work-from-home check-in is not enabled for this organization.", "SESSION_CLOSED");
    if (!wfh) {
      const geo = checkGeofence(ctx.settings, { lat: input.lat, lng: input.lng });
      if (!geo.ok) throw new AttendanceRuleError(geo.message ?? "Outside the allowed area.", "GEOFENCE");
    }
    const today = todayDateOnly();
    const session = await ensureDailySession(ctx.org.id, today, { allowSelf: true });
    return checkInPerson({
      orgId: ctx.org.id,
      settings: ctx.settings,
      person,
      session,
      method: "SELF",
      isRemote: wfh,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
    });
  }

  if (input.action === "out") {
    return checkOutPerson({ orgId: ctx.org.id, settings: ctx.settings, person, lat: input.lat ?? null, lng: input.lng ?? null });
  }
  if (input.action === "break_start") return startBreak(ctx.org.id, person.id);
  return endBreak(ctx.org.id, person.id);
}

/** Admin view of a person's attendance state (none of the self-service action gates). */
export async function getTodayRecordForPerson(orgId: string, personId: string) {
  return findOpenRecord(orgId, personId);
}

export type AttendanceWhere = Prisma.AttendanceRecordWhereInput;
