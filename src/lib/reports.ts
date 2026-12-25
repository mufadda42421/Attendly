import "server-only";
import type { AttendanceStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { addDays, dateKey, dayName, formatDate, formatDuration, formatTime, monthKey, percent, todayDateOnly, weekKey } from "./utils";
import { attendanceScore, emptyCounts, addToCounts, type StatusCounts } from "./attendance";
import type { OrgContext } from "./org";

export const REPORT_TYPES = [
  { value: "daily", label: "Daily attendance", description: "Day-by-day present, absent and late counts", group: "Attendance" },
  { value: "weekly", label: "Weekly attendance", description: "Attendance totals per week", group: "Attendance" },
  { value: "monthly", label: "Monthly attendance", description: "Attendance totals per month", group: "Attendance" },
  { value: "individual", label: "Individual attendance", description: "Per-person attendance percentage", group: "People" },
  { value: "group", label: "Group attendance", description: "Attendance by group, class or department", group: "People" },
  { value: "subject", label: "Period / session attendance", description: "Attendance by subject, event or period session", group: "People" },
  { value: "late", label: "Late arrivals", description: "Every late arrival with minutes late", group: "Exceptions" },
  { value: "absence", label: "Absence report", description: "Absent, excused and on-leave records", group: "Exceptions" },
  { value: "hours", label: "Working hours", description: "Worked hours, breaks and averages", group: "Workforce" },
  { value: "overtime", label: "Overtime", description: "Overtime hours per person", group: "Workforce" },
  { value: "leave", label: "Leave report", description: "Leave requests and decisions", group: "Leave" },
] as const;

export type ReportType = (typeof REPORT_TYPES)[number]["value"];

export interface ReportFilters {
  orgId: string;
  type: ReportType;
  from: Date;
  to: Date;
  groupId?: string | null;
  personId?: string | null;
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  format?: "date" | "time" | "duration" | "percent" | "hours" | "number" | "text";
}

export interface ReportChart {
  type: "bar" | "line" | "area";
  xKey: string;
  series: { key: string; label: string; color: string }[];
  data: Record<string, string | number>[];
}

export interface ReportResult {
  title: string;
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
  summary: { label: string; value: string }[];
  chart: ReportChart | null;
  totalRows: number;
}

type RecordWithPerson = Prisma.AttendanceRecordGetPayload<{
  include: {
    person: { select: { id: true; code: true; fullName: true; designation: true; department: true } };
    session: { select: { kind: true; name: true; groupId: true } };
  };
}>;

const TEXT = (key: string, label: string): ReportColumn => ({ key, label, format: "text" });
const NUM = (key: string, label: string): ReportColumn => ({ key, label, align: "right", format: "number" });
const DATE = (key: string, label: string): ReportColumn => ({ key, label, format: "date" });
const TIME = (key: string, label: string): ReportColumn => ({ key, label, format: "time" });
const DUR = (key: string, label: string): ReportColumn => ({ key, label, align: "right", format: "duration" });
const HRS = (key: string, label: string): ReportColumn => ({ key, label, align: "right", format: "hours" });
const PCT = (key: string, label: string): ReportColumn => ({ key, label, align: "right", format: "percent" });

function summaryFromCounts(c: StatusCounts) {
  const score = attendanceScore(c);
  return [
    { label: "Records", value: String(c.total) },
    { label: "Present", value: String(c.present + c.late + c.remote + c.halfDay) },
    { label: "Late", value: String(c.late) },
    { label: "Absent", value: String(c.absent) },
    { label: "On leave", value: String(c.onLeave) },
    { label: "Attendance rate", value: `${score.rate}%` },
  ];
}

async function fetchDailyRecords(filters: ReportFilters): Promise<RecordWithPerson[]> {
  const where: Prisma.AttendanceRecordWhereInput = {
    orgId: filters.orgId,
    date: { gte: filters.from, lte: filters.to },
    session: { kind: "DAILY" },
    ...(filters.personId ? { personId: filters.personId } : {}),
    ...(filters.groupId ? { person: { groups: { some: { groupId: filters.groupId } } } } : {}),
  };
  return prisma.attendanceRecord.findMany({
    where,
    include: {
      person: { select: { id: true, code: true, fullName: true, designation: true, department: true } },
      session: { select: { kind: true, name: true, groupId: true } },
    },
    orderBy: [{ date: "asc" }, { person: { fullName: "asc" } }],
  });
}

function bucketDates(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  let d = from;
  let guard = 0;
  while (d <= to && guard < 2000) {
    out.push(d);
    d = addDays(d, 1);
    guard++;
  }
  return out;
}

function shortDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
}

async function aggregateByPeriod(
  records: RecordWithPerson[],
  from: Date,
  to: Date,
  mode: "day" | "week" | "month",
): Promise<{ rows: Record<string, string | number | null>[]; chart: ReportChart; counts: StatusCounts }> {
  const buckets = new Map<string, { label: string; sortKey: string; counts: StatusCounts }>();
  if (mode === "day") {
    for (const d of bucketDates(from, to)) {
      const key = dateKey(d);
      buckets.set(key, { label: shortDate(d), sortKey: key, counts: emptyCounts() });
    }
  }
  for (const r of records) {
    const k = mode === "day" ? dateKey(r.date) : mode === "week" ? weekKey(r.date) : monthKey(r.date);
    if (!buckets.has(k)) {
      const label =
        mode === "day"
          ? shortDate(r.date)
          : mode === "week"
            ? `Week of ${shortDate(addDays(r.date, -((r.date.getUTCDay() + 6) % 7)))}`
            : r.date.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
      buckets.set(k, { label, sortKey: k, counts: emptyCounts() });
    }
    addToCounts(buckets.get(k)!.counts, r.status);
  }
  const sorted = Array.from(buckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const totals = emptyCounts();
  const rows: Record<string, string | number | null>[] = [];
  for (const [k, b] of sorted) {
    const c = b.counts;
    for (const s of Object.keys(totals) as (keyof StatusCounts)[]) totals[s] += c[s];
    const score = attendanceScore(c);
    const presentLike = c.present + c.late + c.remote + c.halfDay;
    rows.push({
      [mode === "day" ? "date" : mode === "week" ? "week" : "month"]: mode === "day" ? `${k} · ${dayName(new Date(`${k}T00:00:00Z`).getUTCDay())}` : b.label,
      present: c.present,
      late: c.late,
      remote: c.remote,
      halfDay: c.halfDay,
      absent: c.absent,
      onLeave: c.onLeave,
      excused: c.excused,
      total: c.total,
      rate: score.rate,
      _chart: presentLike,
    });
  }
  const chartData = rows.map((r) => ({
    x: String(r[mode === "day" ? "date" : mode === "week" ? "week" : "month"]).split(" · ")[0],
    present: Number(r._chart ?? 0),
    absent: Number(r.absent ?? 0),
    late: Number(r.late ?? 0),
    onLeave: Number(r.onLeave ?? 0),
    rate: Number(r.rate ?? 0),
  }));
  for (const r of rows) delete (r as Record<string, unknown>)._chart;
  return {
    rows,
    counts: totals,
    chart: {
      type: mode === "day" ? "area" : "bar",
      xKey: "x",
      series: [
        { key: "present", label: "Present", color: "#10b981" },
        { key: "absent", label: "Absent", color: "#f43f5e" },
        { key: "late", label: "Late", color: "#f59e0b" },
        { key: "onLeave", label: "On leave", color: "#94a3b8" },
      ],
      data: chartData,
    },
  };
}

export async function getReport(filters: ReportFilters): Promise<ReportResult> {
  const { type, from, to } = filters;
  const rangeLabel = `${formatDate(from)} – ${formatDate(to)}`;

  if (type === "daily" || type === "weekly" || type === "monthly") {
    const records = await fetchDailyRecords(filters);
    const mode = type === "daily" ? "day" : type === "weekly" ? "week" : "month";
    const { rows, chart, counts } = await aggregateByPeriod(records, from, to, mode);
    const key = mode === "day" ? "date" : mode;
    return {
      title: `${type === "daily" ? "Daily" : type === "weekly" ? "Weekly" : "Monthly"} attendance · ${rangeLabel}`,
      columns: [
        TEXT(key, mode === "day" ? "Date" : mode === "week" ? "Week" : "Month"),
        NUM("present", "Present"),
        NUM("late", "Late"),
        NUM("remote", "Remote"),
        NUM("halfDay", "Half day"),
        NUM("absent", "Absent"),
        NUM("onLeave", "On leave"),
        NUM("excused", "Excused"),
        NUM("total", "Total"),
        PCT("rate", "Rate %"),
      ],
      rows,
      summary: summaryFromCounts(counts),
      chart,
      totalRows: rows.length,
    };
  }

  if (type === "individual" || type === "group") {
    const records = await fetchDailyRecords(filters);
    const totals = emptyCounts();
    for (const r of records) addToCounts(totals, r.status);

    if (type === "individual") {
      const people = filters.personId
        ? await prisma.person.findMany({ where: { orgId: filters.orgId, id: filters.personId }, select: { id: true, code: true, fullName: true, designation: true } })
        : await prisma.person.findMany({
            where: { orgId: filters.orgId, ...(filters.groupId ? { groups: { some: { groupId: filters.groupId } } } : {}) },
            select: { id: true, code: true, fullName: true, designation: true },
            orderBy: { fullName: "asc" },
          });
      const byPerson = new Map<string, { counts: StatusCounts; worked: number; overtime: number; workedDays: number }>();
      for (const p of people) byPerson.set(p.id, { counts: emptyCounts(), worked: 0, overtime: 0, workedDays: 0 });
      for (const r of records) {
        const entry = byPerson.get(r.personId);
        if (!entry) continue;
        addToCounts(entry.counts, r.status);
        if (r.workedMinutes != null) {
          entry.worked += r.workedMinutes;
          entry.workedDays += 1;
        }
        entry.overtime += r.overtimeMinutes;
      }
      const rows = people.map((p) => {
        const e = byPerson.get(p.id)!;
        const c = e.counts;
        const score = attendanceScore(c);
        return {
          code: p.code,
          name: p.fullName,
          designation: p.designation ?? "—",
          present: c.present + c.late + c.remote + c.halfDay,
          late: c.late,
          absent: c.absent,
          onLeave: c.onLeave,
          recorded: c.total,
          rate: score.rate,
          avgHours: e.workedDays ? Math.round((e.worked / e.workedDays / 60) * 10) / 10 : 0,
          overtimeHours: Math.round((e.overtime / 60) * 10) / 10,
          _rate: score.rate,
        };
      });
      const chartRows = [...rows].sort((a, b) => Number(b._rate) - Number(a._rate)).slice(0, 12);
      for (const r of rows) delete (r as Record<string, unknown>)._rate;
      return {
        title: `Individual attendance · ${rangeLabel}`,
        columns: [
          TEXT("code", "ID"),
          TEXT("name", "Name"),
          TEXT("designation", "Designation"),
          NUM("present", "Present"),
          NUM("late", "Late"),
          NUM("absent", "Absent"),
          NUM("onLeave", "On leave"),
          NUM("recorded", "Days marked"),
          PCT("rate", "Rate %"),
          NUM("avgHours", "Avg hours/day"),
          NUM("overtimeHours", "Overtime (h)"),
        ],
        rows,
        summary: summaryFromCounts(totals),
        chart: {
          type: "bar",
          xKey: "name",
          series: [{ key: "rate", label: "Attendance %", color: "#10b981" }],
          data: chartRows.map((r) => ({ name: String(r.name).split(" ")[0], rate: Number(r._rate) })),
        },
        totalRows: rows.length,
      };
    }

    // group report
    const groups = await prisma.group.findMany({
      where: { orgId: filters.orgId, ...(filters.groupId ? { id: filters.groupId } : {}) },
      select: { id: true, name: true, type: true, members: { select: { personId: true } } },
      orderBy: { name: "asc" },
    });
    const personGroupCounts = new Map<string, { counts: StatusCounts; people: Set<string> }>();
    for (const g of groups) personGroupCounts.set(g.id, { counts: emptyCounts(), people: new Set() });
    const unassigned = { counts: emptyCounts(), people: new Set<string>() };
    const groupOf = new Map<string, string[]>();
    for (const g of groups) for (const m of g.members) {
      const list = groupOf.get(m.personId) ?? [];
      list.push(g.id);
      groupOf.set(m.personId, list);
    }
    for (const r of records) {
      const gids = groupOf.get(r.personId) ?? [];
      if (!gids.length) {
        addToCounts(unassigned.counts, r.status);
        unassigned.people.add(r.personId);
        continue;
      }
      for (const gid of gids) {
        const e = personGroupCounts.get(gid);
        if (!e) continue;
        addToCounts(e.counts, r.status);
        e.people.add(r.personId);
      }
    }
    const rows = groups.map((g) => {
      const e = personGroupCounts.get(g.id)!;
      const c = e.counts;
      return {
        group: g.name,
        type: g.type ?? "—",
        people: e.people.size,
        present: c.present + c.late + c.remote + c.halfDay,
        late: c.late,
        absent: c.absent,
        onLeave: c.onLeave,
        rate: attendanceScore(c).rate,
      };
    });
    if (!filters.groupId && unassigned.counts.total > 0) {
      const c = unassigned.counts;
      rows.push({
        group: "Unassigned",
        type: "—",
        people: unassigned.people.size,
        present: c.present + c.late + c.remote + c.halfDay,
        late: c.late,
        absent: c.absent,
        onLeave: c.onLeave,
        rate: attendanceScore(c).rate,
      });
    }
    return {
      title: `Group attendance · ${rangeLabel}`,
      columns: [
        TEXT("group", "Group"),
        TEXT("type", "Type"),
        NUM("people", "People"),
        NUM("present", "Present"),
        NUM("late", "Late"),
        NUM("absent", "Absent"),
        NUM("onLeave", "On leave"),
        PCT("rate", "Rate %"),
      ],
      rows,
      summary: summaryFromCounts(totals),
      chart: {
        type: "bar",
        xKey: "group",
        series: [{ key: "rate", label: "Attendance %", color: "#10b981" }],
        data: rows.map((r) => ({ group: String(r.group), rate: Number(r.rate) })),
      },
      totalRows: rows.length,
    };
  }

  if (type === "subject") {
    const sessions = await prisma.attendanceSession.findMany({
      where: {
        orgId: filters.orgId,
        date: { gte: from, lte: to },
        kind: { in: ["PERIOD", "EVENT", "SHIFT"] },
        ...(filters.groupId ? { groupId: filters.groupId } : {}),
      },
      include: {
        group: { select: { name: true } },
        records: {
          where: { ...(filters.personId ? { personId: filters.personId } : {}) },
          select: { status: true },
        },
      },
      orderBy: [{ date: "asc" }, { name: "asc" }],
    });
    const rows = sessions.map((s) => {
      const c = emptyCounts();
      for (const r of s.records) addToCounts(c, r.status as AttendanceStatus);
      return {
        date: dateKey(s.date),
        session: s.name,
        group: s.group?.name ?? "All",
        kind: s.kind,
        recorded: c.total,
        present: c.present + c.late + c.remote + c.halfDay,
        late: c.late,
        absent: c.absent,
        rate: attendanceScore(c).rate,
      };
    });
    const totals = emptyCounts();
    for (const s of sessions) for (const r of s.records) addToCounts(totals, r.status as AttendanceStatus);
    return {
      title: `Period / session attendance · ${rangeLabel}`,
      columns: [
        DATE("date", "Date"),
        TEXT("session", "Session / Subject"),
        TEXT("group", "Group"),
        TEXT("kind", "Kind"),
        NUM("recorded", "Marked"),
        NUM("present", "Present"),
        NUM("late", "Late"),
        NUM("absent", "Absent"),
        PCT("rate", "Rate %"),
      ],
      rows,
      summary: summaryFromCounts(totals),
      chart: rows.length
        ? {
            type: "bar",
            xKey: "session",
            series: [{ key: "rate", label: "Attendance %", color: "#10b981" }],
            data: rows.map((r) => ({ session: `${r.session} (${r.date.slice(5)})`, rate: Number(r.rate) })),
          }
        : null,
      totalRows: rows.length,
    };
  }

  if (type === "late") {
    const records = await fetchDailyRecords(filters);
    const late = records.filter((r) => r.status === "LATE" || r.lateMinutes > 0);
    const rows = late.map((r) => ({
      date: dateKey(r.date),
      code: r.person.code,
      name: r.person.fullName,
      designation: r.person.designation ?? "—",
      checkIn: r.checkInAt ? formatTime(r.checkInAt) : "—",
      lateMinutes: r.lateMinutes,
      method: r.method,
      note: r.note ?? "",
    }));
    const totalLate = late.reduce((s, r) => s + r.lateMinutes, 0);
    return {
      title: `Late arrivals · ${rangeLabel}`,
      columns: [
        DATE("date", "Date"),
        TEXT("code", "ID"),
        TEXT("name", "Name"),
        TEXT("designation", "Designation"),
        TIME("checkIn", "Check-in"),
        DUR("lateMinutes", "Late by"),
        TEXT("method", "Method"),
        TEXT("note", "Note"),
      ],
      rows,
      summary: [
        { label: "Late arrivals", value: String(late.length) },
        { label: "People", value: String(new Set(late.map((r) => r.personId)).size) },
        { label: "Total time late", value: formatDuration(totalLate) },
        { label: "Average late by", value: late.length ? formatDuration(Math.round(totalLate / late.length)) : "—" },
      ],
      chart: late.length
        ? {
            type: "bar",
            xKey: "name",
            series: [{ key: "count", label: "Late arrivals", color: "#f59e0b" }],
            data: Object.entries(
              late.reduce<Record<string, number>>((acc, r) => {
                acc[r.person.fullName] = (acc[r.person.fullName] ?? 0) + 1;
                return acc;
              }, {}),
            )
              .map(([name, count]) => ({ name: name.split(" ")[0], count }))
              .sort((a, b) => b.count - a.count)
              .slice(0, 10),
          }
        : null,
      totalRows: rows.length,
    };
  }

  if (type === "absence") {
    const records = await fetchDailyRecords(filters);
    const filtered = records.filter((r) => ["ABSENT", "ON_LEAVE", "EXCUSED"].includes(r.status));
    const rows = filtered.map((r) => ({
      date: dateKey(r.date),
      code: r.person.code,
      name: r.person.fullName,
      designation: r.person.designation ?? "—",
      status: r.status,
      method: r.method,
      note: r.note ?? "",
    }));
    const count = (s: string) => filtered.filter((r) => r.status === s).length;
    return {
      title: `Absence report · ${rangeLabel}`,
      columns: [
        DATE("date", "Date"),
        TEXT("code", "ID"),
        TEXT("name", "Name"),
        TEXT("designation", "Designation"),
        TEXT("status", "Status"),
        TEXT("method", "Method"),
        TEXT("note", "Note"),
      ],
      rows,
      summary: [
        { label: "Absent", value: String(count("ABSENT")) },
        { label: "On leave", value: String(count("ON_LEAVE")) },
        { label: "Excused", value: String(count("EXCUSED")) },
        { label: "People affected", value: String(new Set(filtered.map((r) => r.personId)).size) },
      ],
      chart: filtered.length
        ? {
            type: "bar",
            xKey: "name",
            series: [{ key: "count", label: "Days absent", color: "#f43f5e" }],
            data: Object.entries(
              filtered.reduce<Record<string, number>>((acc, r) => {
                acc[r.person.fullName] = (acc[r.person.fullName] ?? 0) + 1;
                return acc;
              }, {}),
            )
              .map(([name, count]) => ({ name: name.split(" ")[0], count }))
              .sort((a, b) => b.count - a.count)
              .slice(0, 10),
          }
        : null,
      totalRows: rows.length,
    };
  }

  if (type === "hours" || type === "overtime") {
    const records = await fetchDailyRecords(filters);
    const byPerson = new Map<
      string,
      { code: string; name: string; worked: number; overtime: number; breaks: number; days: number; overtimeDays: number; maxOvertime: number }
    >();
    for (const r of records) {
      if (r.workedMinutes == null) continue;
      let e = byPerson.get(r.personId);
      if (!e) {
        e = { code: r.person.code, name: r.person.fullName, worked: 0, overtime: 0, breaks: 0, days: 0, overtimeDays: 0, maxOvertime: 0 };
        byPerson.set(r.personId, e);
      }
      e.worked += r.workedMinutes;
      e.overtime += r.overtimeMinutes;
      e.breaks += r.breakMinutes;
      e.days += 1;
      if (r.overtimeMinutes > 0) {
        e.overtimeDays += 1;
        e.maxOvertime = Math.max(e.maxOvertime, r.overtimeMinutes);
      }
    }
    const list = Array.from(byPerson.values()).sort((a, b) => (type === "overtime" ? b.overtime - a.overtime : a.name.localeCompare(b.name)));
    const totalWorked = list.reduce((s, e) => s + e.worked, 0);
    const totalOvertime = list.reduce((s, e) => s + e.overtime, 0);
    const rows = list.map((e) => ({
      code: e.code,
      name: e.name,
      days: e.days,
      workedHours: Math.round((e.worked / 60) * 10) / 10,
      avgHours: e.days ? Math.round((e.worked / e.days / 60) * 10) / 10 : 0,
      breakHours: Math.round((e.breaks / 60) * 10) / 10,
      overtimeHours: Math.round((e.overtime / 60) * 10) / 10,
      overtimeDays: e.overtimeDays,
      maxOvertime: e.maxOvertime,
    }));
    const top = [...rows].sort((a, b) => Number(b.overtimeHours) - Number(a.overtimeHours)).slice(0, 10);
    return {
      title: `${type === "hours" ? "Working hours" : "Overtime"} · ${rangeLabel}`,
      columns: [
        TEXT("code", "ID"),
        TEXT("name", "Name"),
        NUM("days", "Days worked"),
        NUM("workedHours", "Worked (h)"),
        NUM("avgHours", "Avg (h/day)"),
        NUM("breakHours", "Breaks (h)"),
        NUM("overtimeHours", "Overtime (h)"),
        NUM("overtimeDays", "Overtime days"),
        DUR("maxOvertime", "Max overtime in a day"),
      ],
      rows,
      summary: [
        { label: "People", value: String(list.length) },
        { label: "Total worked", value: `${Math.round((totalWorked / 60) * 10) / 10}h` },
        { label: "Total overtime", value: `${Math.round((totalOvertime / 60) * 10) / 10}h` },
        { label: "Avg overtime / person", value: list.length ? `${Math.round((totalOvertime / 60 / list.length) * 10) / 10}h` : "0h" },
      ],
      chart: top.length
        ? {
            type: "bar",
            xKey: "name",
            series: [{ key: "hours", label: type === "overtime" ? "Overtime (h)" : "Worked (h)", color: type === "overtime" ? "#f59e0b" : "#10b981" }],
            data: top.map((r) => ({ name: String(r.name).split(" ")[0], hours: Number(type === "overtime" ? r.overtimeHours : r.workedHours) })),
          }
        : null,
      totalRows: rows.length,
    };
  }

  // leave report
  const requests = await prisma.leaveRequest.findMany({
    where: {
      orgId: filters.orgId,
      startDate: { lte: to },
      endDate: { gte: from },
      ...(filters.personId ? { personId: filters.personId } : {}),
      ...(filters.groupId ? { person: { groups: { some: { groupId: filters.groupId } } } } : {}),
    },
    include: {
      person: { select: { code: true, fullName: true, designation: true } },
      leaveType: { select: { name: true, code: true } },
    },
    orderBy: { startDate: "desc" },
  });
  const rows = requests.map((r) => ({
    person: r.person.fullName,
    code: r.person.code,
    type: r.leaveType.name,
    startDate: dateKey(r.startDate),
    endDate: dateKey(r.endDate),
    days: r.days,
    status: r.status,
    reason: r.reason ?? "",
  }));
  const sumDays = (status: string) => requests.filter((r) => r.status === status).reduce((s, r) => s + r.days, 0);
  return {
    title: `Leave report · ${rangeLabel}`,
    columns: [
      TEXT("person", "Person"),
      TEXT("code", "ID"),
      TEXT("type", "Leave type"),
      DATE("startDate", "From"),
      DATE("endDate", "To"),
      NUM("days", "Days"),
      TEXT("status", "Status"),
      TEXT("reason", "Reason"),
    ],
    rows,
    summary: [
      { label: "Requests", value: String(requests.length) },
      { label: "Approved days", value: String(sumDays("APPROVED")) },
      { label: "Pending days", value: String(sumDays("PENDING")) },
      { label: "Rejected days", value: String(sumDays("REJECTED")) },
    ],
    chart: requests.length
      ? {
          type: "bar",
          xKey: "type",
          series: [{ key: "days", label: "Days", color: "#0ea5e9" }],
          data: Object.values(
            requests.reduce<Record<string, { type: string; days: number }>>((acc, r) => {
              const key = r.leaveType.name;
              acc[key] = acc[key] ?? { type: key, days: 0 };
              acc[key].days += r.days;
              return acc;
            }, {}),
          ),
        }
      : null,
    totalRows: rows.length,
  };
}

// ─── Dashboard analytics ────────────────────────────────────────────────────

export interface DashboardData {
  today: string;
  totalPeople: number;
  markedToday: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  onLeaveToday: number;
  remoteToday: number;
  unmarkedToday: number;
  rateToday: number;
  trend: { date: string; present: number; absent: number; late: number; onLeave: number; rate: number }[];
  distribution: { status: AttendanceStatus; count: number }[];
  groups: { id: string; name: string; people: number; present: number; absent: number; late: number; rate: number }[];
  lowAttendance: { id: string; code: string; fullName: string; rate: number; absent: number; recorded: number }[];
  pendingLeave: number;
  sessionsToday: { id: string; name: string; kind: string; group: string | null; date: string; records: number; present: number }[];
  recentActivity: { id: string; action: string; actor: string; entity: string | null; createdAt: Date }[];
}

export async function getDashboardData(ctx: OrgContext): Promise<DashboardData> {
  const orgId = ctx.org.id;
  const today = todayDateOnly();
  const threshold = ctx.settings.attendance.lowAttendanceThreshold;

  const [totalPeople, people, todayRecords, trendRecords, groups, pendingLeave, activity, sessions] = await Promise.all([
    prisma.person.count({ where: { orgId, status: "ACTIVE" } }),
    prisma.person.findMany({
      where: { orgId, status: "ACTIVE" },
      select: { id: true, code: true, fullName: true, groups: { include: { group: { select: { id: true, name: true } } } } },
    }),
    prisma.attendanceRecord.findMany({
      where: { orgId, date: today },
      include: { session: { select: { kind: true } } },
      orderBy: { updatedAt: "asc" },
    }),
    prisma.attendanceRecord.findMany({
      where: { orgId, date: { gte: addDays(today, -13), lte: today }, session: { kind: "DAILY" } },
      select: { date: true, status: true },
    }),
    prisma.group.findMany({
      where: { orgId, isActive: true },
      select: { id: true, name: true, members: { select: { personId: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.leaveRequest.count({ where: { orgId, status: "PENDING" } }),
    prisma.auditLog.findMany({
      where: { orgId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { user: { select: { name: true } } },
    }),
    prisma.attendanceSession.findMany({
      where: { orgId, date: today, kind: { not: "DAILY" } },
      include: { group: { select: { name: true } }, records: { select: { status: true } } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  // Reduce today's records to one status per person (daily register wins).
  const perPerson = new Map<string, { status: AttendanceStatus; kind: string }>();
  for (const r of todayRecords) {
    const prev = perPerson.get(r.personId);
    if (!prev || r.session.kind === "DAILY") {
      perPerson.set(r.personId, { status: r.status, kind: r.session.kind });
    }
  }
  const dist = new Map<AttendanceStatus, number>();
  for (const { status } of perPerson.values()) dist.set(status, (dist.get(status) ?? 0) + 1);
  const get = (s: AttendanceStatus) => dist.get(s) ?? 0;
  const presentToday = get("PRESENT") + get("LATE") + get("REMOTE") + get("HALF_DAY");
  const markedToday = perPerson.size;
  const rateToday = markedToday ? Math.round(((get("PRESENT") + get("LATE") + get("REMOTE") + get("HALF_DAY") * 0.5) / markedToday) * 1000) / 10 : 0;

  // 14-day trend
  const byDay = new Map<string, StatusCounts>();
  for (let i = 13; i >= 0; i--) {
    const k = dateKey(addDays(today, -i));
    byDay.set(k, emptyCounts());
  }
  for (const r of trendRecords) {
    const k = dateKey(r.date);
    const c = byDay.get(k);
    if (c) addToCounts(c, r.status);
  }
  const trend = Array.from(byDay.entries()).map(([k, c]) => {
    const d = new Date(`${k}T00:00:00Z`);
    return {
      date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }),
      present: c.present + c.late + c.remote + c.halfDay,
      absent: c.absent,
      late: c.late,
      onLeave: c.onLeave,
      rate: attendanceScore(c).rate,
    };
  });

  // Group breakdown today
  const statusByPerson = new Map<string, AttendanceStatus>();
  for (const [pid, v] of perPerson) statusByPerson.set(pid, v.status);
  const groupRows = groups.map((g) => {
    const members = g.members.map((m) => m.personId).filter((pid) => people.some((p) => p.id === pid));
    let present = 0;
    let absent = 0;
    let late = 0;
    let marked = 0;
    for (const pid of members) {
      const s = statusByPerson.get(pid);
      if (!s) continue;
      marked++;
      if (s === "ABSENT") absent++;
      else {
        present++;
        if (s === "LATE") late++;
      }
    }
    return { id: g.id, name: g.name, people: members.length, present, absent, late, rate: marked ? Math.round((present / marked) * 1000) / 10 : 0 };
  });

  // Low attendance over the last 30 days
  const monthAgo = addDays(today, -29);
  const grouped = await prisma.attendanceRecord.groupBy({
    by: ["personId", "status"],
    where: { orgId, date: { gte: monthAgo, lte: today }, session: { kind: "DAILY" } },
    _count: { _all: true },
  });
  const perPersonCounts = new Map<string, StatusCounts>();
  for (const g of grouped) {
    const c = perPersonCounts.get(g.personId) ?? emptyCounts();
    addToCounts(c, g.status, g._count._all);
    perPersonCounts.set(g.personId, c);
  }
  const lowAttendance = people
    .map((p) => {
      const c = perPersonCounts.get(p.id) ?? emptyCounts();
      const score = attendanceScore(c);
      return { id: p.id, code: p.code, fullName: p.fullName, rate: score.rate, absent: c.absent, recorded: score.countable };
    })
    .filter((p) => p.recorded >= 3 && p.rate < threshold)
    .sort((a, b) => a.rate - b.rate)
    .slice(0, 8);

  return {
    today: dateKey(today),
    totalPeople,
    markedToday,
    presentToday,
    absentToday: get("ABSENT"),
    lateToday: get("LATE"),
    onLeaveToday: get("ON_LEAVE"),
    remoteToday: get("REMOTE"),
    unmarkedToday: Math.max(0, totalPeople - markedToday),
    rateToday,
    trend,
    distribution: (["PRESENT", "LATE", "REMOTE", "HALF_DAY", "ABSENT", "ON_LEAVE", "EXCUSED"] as AttendanceStatus[]).map((status) => ({
      status,
      count: get(status),
    })),
    groups: groupRows,
    lowAttendance,
    pendingLeave,
    sessionsToday: sessions.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      group: s.group?.name ?? null,
      date: dateKey(s.date),
      records: s.records.length,
      present: s.records.filter((r) => ["PRESENT", "LATE", "REMOTE", "HALF_DAY"].includes(r.status)).length,
    })),
    recentActivity: activity.map((a) => ({
      id: a.id,
      action: a.action,
      actor: a.user?.name ?? a.actorEmail ?? "System",
      entity: a.entity,
      createdAt: a.createdAt,
    })),
  };
}
