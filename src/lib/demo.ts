import type { AttendanceStatus, OrgType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ensureDailySession, recomputeRecordData, resolveSchedule } from "./attendance";
import { defaultSettings, type OrgSettings } from "./org-settings";
import { ORG_PRESETS } from "./org-presets";
import { addDays, toDateOnly, todayDateOnly } from "./utils";

const NAME_POOL = [
  "Aarav Sharma", "Priya Patel", "Rohan Mehta", "Ananya Iyer", "Vikram Singh", "Sneha Reddy",
  "Arjun Nair", "Kavya Krishnan", "Aditya Verma", "Meera Joshi", "Karan Kapoor", "Isha Gupta",
  "Siddharth Rao", "Neha Desai", "Rahul Kulkarni", "Pooja Bhatt", "Manish Tiwari", "Divya Menon",
  "Nikhil Chawla", "Riya Sen", "Farhan Khan", "Zoya Ahmed", "Imran Shaikh", "Ayesha Siddiqui",
  "Daniel Carter", "Sofia Martinez", "Liam O'Connor", "Emma Wilson", "Noah Johnson", "Olivia Brown",
  "Ethan Clark", "Maya Thompson", "Lucas Wright", "Chloe Adams", "James Walker", "Grace Hall",
  "Hassan Ali", "Fatima Noor", "Omar Farooq", "Sara Iqbal", "Dev Malhotra", "Tara Bose",
];

export const CODE_PREFIX: Record<OrgType, string> = {
  SCHOOL: "STU",
  UNIVERSITY: "STU",
  OFFICE: "EMP",
  HOSPITAL: "MED",
  FACTORY: "WRK",
  EVENT: "ATT",
  SPORTS_CLUB: "PLY",
  NGO: "VOL",
  GOVERNMENT: "OFF",
  COACHING_CENTER: "STU",
  RESTAURANT: "EMP",
  OTHER: "MEM",
};

function emailFor(fullName: string, i: number): string {
  const clean = fullName.toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/);
  return `${clean[0]}.${clean[clean.length - 1]}${i > 9 ? i : ""}@example.com`;
}

function phoneFor(i: number): string {
  return `+91 98${String(10000000 + ((i * 7919) % 89999999)).slice(0, 8)}`;
}

export interface SamplePersonInput {
  code: string;
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  groupId: string | null;
  joiningDate: Date;
}

export function buildSamplePeople(type: OrgType, groups: { id: string; name: string; type: string | null }[], count = 18): SamplePersonInput[] {
  const preset = ORG_PRESETS[type];
  const prefix = CODE_PREFIX[type];
  const out: SamplePersonInput[] = [];
  const today = todayDateOnly();
  for (let i = 0; i < count; i++) {
    const fullName = NAME_POOL[(i + preset.label.length) % NAME_POOL.length] + (i >= NAME_POOL.length ? ` ${Math.floor(i / NAME_POOL.length) + 1}` : "");
    const group = groups.length ? groups[i % groups.length] : null;
    out.push({
      code: `${prefix}-${String(1001 + i)}`,
      fullName,
      email: emailFor(fullName, i),
      phone: phoneFor(i),
      designation: preset.sampleDesignations[i % preset.sampleDesignations.length],
      department: group?.name ?? "",
      groupId: group?.id ?? null,
      joiningDate: addDays(today, -(30 + i * 17)),
    });
  }
  return out;
}

/** Insert sample people (with group membership) for an organization. */
export async function insertSamplePeople(
  orgId: string,
  type: OrgType,
  groups: { id: string; name: string; type: string | null }[],
  count = 18,
) {
  const people = buildSamplePeople(type, groups, count);
  const created = [];
  for (const p of people) {
    const person = await prisma.person.create({
      data: {
        orgId,
        code: p.code,
        fullName: p.fullName,
        email: p.email,
        phone: p.phone,
        designation: p.designation,
        department: p.department,
        joiningDate: p.joiningDate,
        status: "ACTIVE",
        groups: p.groupId ? { create: [{ groupId: p.groupId, isPrimary: true }] } : undefined,
      },
    });
    created.push(person);
  }
  return created;
}

const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

/** Create realistic attendance history for the last `days` working days. */
export async function generateSampleAttendance(opts: {
  orgId: string;
  settings?: OrgSettings;
  people: { id: string }[];
  type: OrgType;
  days?: number;
  endDate?: Date;
  skipDates?: Set<string>;
}) {
  const settings = opts.settings ?? defaultSettings(opts.type);
  const workDays = new Set(settings.workingHours.workDays.length ? settings.workingHours.workDays : [1, 2, 3, 4, 5]);
  const end = opts.endDate ?? todayDateOnly();
  const people = opts.people;
  if (!people.length) return { sessions: 0, records: 0 };

  // Pre-compute schedules (per person shift or org hours) once.
  const schedules = new Map<string, Awaited<ReturnType<typeof resolveSchedule>>>();
  for (const p of people) {
    schedules.set(p.id, await resolveSchedule(opts.orgId, p.id, end, settings));
  }

  let sessions = 0;
  let records = 0;
  const totalDays = opts.days ?? 21;
  let cursor = end;
  const dates: Date[] = [];
  while (dates.length < totalDays) {
    if (workDays.has(cursor.getUTCDay()) && !opts.skipDates?.has(cursor.toISOString().slice(0, 10))) dates.push(cursor);
    cursor = addDays(cursor, -1);
    if (dates.length === 0 && addDays(end, -120) > cursor) break; // safety
  }

  for (const date of dates) {
    const session = await ensureDailySession(opts.orgId, date);
    sessions++;
    const dayRows: Prisma.AttendanceRecordCreateManyInput[] = [];
    for (let i = 0; i < people.length; i++) {
      const person = people[i];
      const r = Math.random();
      let status: AttendanceStatus;
      if (r < 0.8) status = "PRESENT";
      else if (r < 0.87) status = "LATE";
      else if (r < 0.95) status = "ABSENT";
      else if (r < 0.98) status = "ON_LEAVE";
      else if (r < 0.99) status = "HALF_DAY";
      else status = "EXCUSED";

      const sched = schedules.get(person.id)!;
      const [sh, sm] = sched.start.split(":").map(Number);
      const [eh, em] = sched.end.split(":").map(Number);
      let checkInAt: Date | null = null;
      let checkOutAt: Date | null = null;
      let breakMinutes = 0;

      if (["PRESENT", "LATE", "HALF_DAY"].includes(status)) {
        const jitter = status === "LATE" ? rand(15, 45) : rand(-12, 6);
        checkInAt = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), sh, sm + jitter, 0, 0);
        const endJitter = status === "HALF_DAY" ? -rand(150, 220) : rand(-5, 35);
        checkOutAt = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), eh, em + endJitter, 0, 0);
        breakMinutes = sched.breakMinutes;
      }

      const metrics = recomputeRecordData({ checkInAt, checkOutAt, breakMinutes }, sched);
      dayRows.push({
        orgId: opts.orgId,
        sessionId: session.id,
        personId: person.id,
        date,
        status,
        method: "MANUAL",
        checkInAt,
        checkOutAt,
        breakMinutes,
        workedMinutes: metrics.workedMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        lateMinutes: metrics.lateMinutes,
        earlyLeaveMinutes: metrics.earlyLeaveMinutes,
        isRemote: false,
      });
    }
    // Only write rows that do not already exist (unique sessionId + personId).
    const existing = await prisma.attendanceRecord.findMany({
      where: { sessionId: session.id },
      select: { personId: true },
    });
    const have = new Set(existing.map((e) => e.personId));
    const fresh = dayRows.filter((r) => !have.has(r.personId));
    if (fresh.length) {
      await prisma.attendanceRecord.createMany({ data: fresh, skipDuplicates: true });
      records += fresh.length;
    }
  }
  return { sessions, records };
}

export function sampleJoiningDate(i: number): Date {
  return addDays(toDateOnly("2024-01-15"), i * 9);
}
