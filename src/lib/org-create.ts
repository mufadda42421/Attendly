import type { Organization, OrgType } from "@prisma/client";
import { prisma } from "./prisma";
import { presetFor } from "./org-presets";
import { defaultSettings } from "./org-settings";
import { slugify } from "./utils";
import { insertSamplePeople, generateSampleAttendance } from "./demo";

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const exists = await prisma.organization.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Create an organization from an onboarding choice. The preset decides the
 * terminology, default features, groups, shifts and leave types.
 */
export async function createOrganization(opts: {
  name: string;
  type: OrgType;
  ownerUserId: string;
  sampleData?: boolean;
}): Promise<Organization> {
  const preset = presetFor(opts.type);
  const slug = await uniqueSlug(opts.name);
  const settings = defaultSettings(opts.type);

  const freePlan = await prisma.plan.findFirst({ orderBy: { sortOrder: "asc" } });

  const org = await prisma.organization.create({
    data: {
      name: opts.name.trim(),
      slug,
      type: opts.type,
      status: "ACTIVE",
      settings: settings as unknown as object,
      createdById: opts.ownerUserId,
      memberships: {
        create: { userId: opts.ownerUserId, role: "OWNER", status: "ACTIVE" },
      },
      ...(freePlan
        ? { subscription: { create: { planId: freePlan.id, status: "ACTIVE", billingCycle: "monthly" } } }
        : {}),
    },
  });

  // Default groups
  const groups = [];
  for (const g of preset.defaultGroups) {
    groups.push(
      await prisma.group.create({
        data: { orgId: org.id, name: g.name, type: g.type, description: `${preset.terminology.group} group` },
      }),
    );
  }

  // Default leave types
  for (const lt of preset.defaultLeaveTypes) {
    await prisma.leaveType.create({
      data: {
        orgId: org.id,
        name: lt.name,
        code: lt.code,
        color: lt.color,
        annualAllowance: lt.annualAllowance,
        isPaid: lt.code !== "UNPAID",
      },
    });
  }

  // Default shifts
  for (const s of preset.defaultShifts) {
    await prisma.shift.create({
      data: {
        orgId: org.id,
        name: s.name,
        startTime: s.startTime,
        endTime: s.endTime,
        breakMinutes: s.breakMinutes,
        graceMinutes: settings.workingHours.graceMinutes,
        workDays: settings.workingHours.workDays,
        color: s.color,
      },
    });
  }

  // Default holidays (a few common ones for the current year)
  const year = new Date().getFullYear();
  const holidays = [
    { name: "New Year's Day", date: new Date(Date.UTC(year, 0, 1)), recurring: true },
    { name: "Labour Day", date: new Date(Date.UTC(year, 4, 1)), recurring: true },
    { name: "Independence Day", date: new Date(Date.UTC(year, 7, 15)), recurring: true },
    { name: "Christmas Day", date: new Date(Date.UTC(year, 11, 25)), recurring: true },
  ];
  await prisma.holiday.createMany({
    data: holidays.map((h) => ({ orgId: org.id, ...h })),
    skipDuplicates: true,
  });

  if (opts.sampleData) {
    const people = await insertSamplePeople(org.id, opts.type, groups, 18);
    await generateSampleAttendance({ orgId: org.id, settings, people, type: opts.type, days: 14 });
    // Default leave balances for the current year
    const leaveTypes = await prisma.leaveType.findMany({ where: { orgId: org.id } });
    const balances = [];
    for (const lt of leaveTypes) {
      for (const p of people) {
        balances.push({
          orgId: org.id,
          personId: p.id,
          leaveTypeId: lt.id,
          year,
          allocated: lt.annualAllowance,
          used: 0,
        });
      }
    }
    if (balances.length) await prisma.leaveBalance.createMany({ data: balances, skipDuplicates: true });
  }

  return org;
}
