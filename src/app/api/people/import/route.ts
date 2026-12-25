import { prisma } from "@/lib/prisma";
import { apiRoute, ok, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { parseSpreadsheet } from "@/lib/import-export";
import { CODE_PREFIX } from "@/lib/demo";
import { audit } from "@/lib/audit";
import { toDateOnly } from "@/lib/utils";
import { LIMIT_UNLIMITED } from "@/lib/limits";

function parseDate(value: string): Date | null {
  if (!value) return null;
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
  const dmy = value.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) return new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) return toDateOnly(d);
  return null;
}

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("people.import", { feature: "attendance_import" });
  const info = await clientInfo();

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "Choose a CSV or Excel file to upload.");
  if (file.size > 5 * 1024 * 1024) throw new ApiError(400, "File is too large. The maximum size is 5 MB.");

  let sheet;
  try {
    sheet = await parseSpreadsheet(file.name, Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    throw new ApiError(400, e instanceof Error ? e.message : "Could not read the file.");
  }
  if (!sheet.rows.length) throw new ApiError(400, "No data rows found. The first row must contain column headers.");
  if (sheet.rows.length > 2000) throw new ApiError(400, "Too many rows in one import (max 2000).");

  const existing = await prisma.person.findMany({ where: { orgId: ctx.org.id }, select: { code: true, email: true } });
  const usedCodes = new Set(existing.map((e) => e.code.toUpperCase()));
  const usedEmails = new Set(existing.map((e) => (e.email ?? "").toLowerCase()).filter(Boolean));
  const orgGroups = await prisma.group.findMany({ where: { orgId: ctx.org.id }, select: { id: true, name: true } });
  const groupMap = new Map(orgGroups.map((g) => [g.name.toLowerCase(), g.id]));
  const errors: { row: number; message: string }[] = [];
  const toCreate: {
    row: number;
    code: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    designation: string | null;
    department: string | null;
    joiningDate: Date | null;
    status: "ACTIVE" | "INACTIVE";
    groupId: string | null;
  }[] = [];

  const existingCount = await ctx.count.people();
  const maxPeople = ctx.limits.maxPeople;
  let plannedCount = 0;
  let autoNumber = existingCount + 1001;
  const prefix = CODE_PREFIX[ctx.org.type] ?? "MEM";

  for (let i = 0; i < sheet.rows.length; i++) {
    const r = sheet.rows[i];
    const row = i + 2;
    const fullName = (r.full_name || r.name || r.fullname || "").trim();
    if (fullName.length < 2) {
      errors.push({ row, message: "Full name is missing (use the full_name column)." });
      continue;
    }
    let code = (r.code || r.id || r.employee_id || r.student_id || r.person_code || "").trim().toUpperCase();
    if (code) {
      if (usedCodes.has(code)) {
        errors.push({ row, message: `Duplicate ID "${code}" — already exists or repeated in the file.` });
        continue;
      }
    } else {
      // Generate the next free ID automatically.
      do {
        code = `${prefix}-${autoNumber++}`;
      } while (usedCodes.has(code));
    }
    const email = (r.email || "").trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ row, message: `Invalid email "${email}".` });
      continue;
    }
    if (email && usedEmails.has(email)) {
      errors.push({ row, message: `Duplicate email "${email}" — a person with this email already exists.` });
      continue;
    }
    const statusRaw = (r.status || "ACTIVE").trim().toUpperCase();
    const status = statusRaw === "INACTIVE" || statusRaw === "DISABLED" ? "INACTIVE" : "ACTIVE";
    const joiningRaw = (r.joining_date || r.joiningdate || r.join_date || "").trim();
    const joiningDate = parseDate(joiningRaw);
    if (joiningRaw && !joiningDate) {
      errors.push({ row, message: `Invalid joining date "${joiningRaw}" (use YYYY-MM-DD).` });
      continue;
    }
    if (maxPeople !== LIMIT_UNLIMITED && existingCount + plannedCount + 1 > maxPeople) {
      errors.push({ row, message: `Plan limit reached: your ${ctx.planName} plan allows up to ${maxPeople} people. Upgrade to import more.` });
      continue;
    }
    const groupName = (r.group || r.department || "").trim();
    let groupId: string | null = null;
    if (groupName) {
      const key = groupName.toLowerCase();
      if (!groupMap.has(key)) {
        const created = await prisma.group.create({ data: { orgId: ctx.org.id, name: groupName, type: "group" } });
        groupMap.set(key, created.id);
        orgGroups.push({ id: created.id, name: groupName });
      }
      groupId = groupMap.get(key) ?? null;
    }
    usedCodes.add(code);
    if (email) usedEmails.add(email);
    plannedCount++;
    toCreate.push({
      row,
      code,
      fullName,
      email: email || null,
      phone: (r.phone || r.mobile || "").trim() || null,
      designation: (r.designation || r.role || r.position || "").trim() || null,
      department: (r.department || groupName || "").trim() || null,
      joiningDate,
      status,
      groupId,
    });
  }

  let created = 0;
  for (const p of toCreate) {
    try {
      await prisma.person.create({
        data: {
          orgId: ctx.org.id,
          code: p.code,
          fullName: p.fullName,
          email: p.email,
          phone: p.phone,
          designation: p.designation,
          department: p.department,
          joiningDate: p.joiningDate,
          status: p.status,
          groups: p.groupId ? { create: [{ groupId: p.groupId, isPrimary: true }] } : undefined,
        },
      });
      created++;
    } catch {
      errors.push({ row: p.row, message: `Could not save "${p.fullName}" (ID ${p.code}). It may have been created by another request.` });
    }
  }

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "people.imported",
    entity: "Person",
    meta: { file: file.name, created, skipped: errors.length },
    ip: info.ip,
  });

  return ok({ ok: true, created, skipped: errors.length, errors: errors.slice(0, 100), totalRows: sheet.rows.length });
});
