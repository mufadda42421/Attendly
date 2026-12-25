/**
 * Attendly seed script.
 * Creates subscription plans, the platform super admin, platform settings and
 * four realistic demo organizations with people, groups, attendance, shifts,
 * leave data and an open event session.
 *
 * Run: npm run db:seed   (idempotent: existing plans/users/orgs are kept)
 */
import { PrismaClient, type OrgType, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createOrganization } from "../src/lib/org-create";
import { insertSamplePeople, generateSampleAttendance } from "../src/lib/demo";
import { addDays, toDateOnly, todayDateOnly, newTokenSafe } from "./seed-utils";
import { applyApprovedLeaveToAttendance, computeWorkMetrics, resolveSchedule } from "../src/lib/attendance";
import { parseSettings } from "../src/lib/org-settings";

try {
  process.loadEnvFile?.(".env");
} catch {
  // .env is optional when variables come from the environment
}

const prisma = new PrismaClient();
const PEPPER = process.env.PASSWORD_PEPPER ?? "";
const hash = (pw: string) => bcrypt.hash(pw + PEPPER, 11);

const ALL_FEATURES = [
  "manual_attendance", "qr_attendance", "pin_attendance", "self_service", "location_attendance", "biometric",
  "attendance_import", "office_suite", "education_suite", "event_suite", "leave_management", "shifts_scheduling",
  "overtime_tracking", "remote_work", "custom_fields", "custom_roles", "multi_branch", "audit_logs",
  "notifications", "exports", "advanced_reports", "pdf_reports", "api_access",
];
const PRO_FEATURES = [
  "manual_attendance", "qr_attendance", "pin_attendance", "self_service", "attendance_import", "office_suite",
  "education_suite", "event_suite", "leave_management", "shifts_scheduling", "overtime_tracking", "remote_work",
  "custom_fields", "notifications", "exports",
];
const BUSINESS_FEATURES = [...PRO_FEATURES, "location_attendance", "biometric", "custom_roles", "multi_branch", "audit_logs", "advanced_reports", "pdf_reports", "api_access"];
const FREE_FEATURES = ["manual_attendance", "notifications"];

async function seedPlans() {
  const plans = [
    {
      name: "Free", slug: "free", description: "For small teams getting started with attendance.",
      priceMonthly: 0, priceYearly: 0, sortOrder: 1, isPublic: true,
      limits: { maxPeople: 25, maxGroups: 3, maxMembers: 3, maxAdmins: 1, maxBranches: 1 },
      features: FREE_FEATURES,
    },
    {
      name: "Pro", slug: "pro", description: "Advanced attendance methods, leave, shifts and exports.",
      priceMonthly: 1900, priceYearly: 19000, sortOrder: 2, isPublic: true,
      limits: { maxPeople: 250, maxGroups: 25, maxMembers: 15, maxAdmins: 5, maxBranches: 1 },
      features: PRO_FEATURES,
    },
    {
      name: "Business", slug: "business", description: "Multiple branches, custom roles, geofencing and advanced analytics.",
      priceMonthly: 7900, priceYearly: 79000, sortOrder: 3, isPublic: true,
      limits: { maxPeople: 2500, maxGroups: 150, maxMembers: 100, maxAdmins: 25, maxBranches: 25 },
      features: BUSINESS_FEATURES,
    },
    {
      name: "Enterprise", slug: "enterprise", description: "Custom limits, enterprise integrations and dedicated administration.",
      priceMonthly: 0, priceYearly: 0, sortOrder: 4, isPublic: true,
      limits: { maxPeople: -1, maxGroups: -1, maxMembers: -1, maxAdmins: -1, maxBranches: -1 },
      features: ALL_FEATURES,
    },
  ];
  const out: Record<string, string> = {};
  for (const p of plans) {
    const plan = await prisma.plan.upsert({
      where: { slug: p.slug },
      create: { ...p, currency: "USD" },
      update: { description: p.description, limits: p.limits, features: p.features, sortOrder: p.sortOrder },
    });
    out[p.slug] = plan.id;
  }
  return out;
}

async function seedPlatform(planIds: Record<string, string>) {
  const email = (process.env.SUPER_ADMIN_EMAIL || "admin@attendly.local").toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || "Admin@12345";
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    await prisma.user.create({
      data: { name: "Platform Admin", email, passwordHash: await hash(password), isPlatformAdmin: true },
    });
    console.log(`  platform admin: ${email} / ${password}`);
  }
  await prisma.platformSetting.upsert({
    where: { key: "general" },
    create: { key: "general", value: { allowSignups: true, supportEmail: "jaorawalamuaddal7@gmail.com", maintenanceMessage: "" } },
    update: {},
  });
  return planIds;
}

interface DemoMember {
  name: string;
  email: string;
  role: Role;
  linkFirstPerson?: boolean;
}

interface DemoOrg {
  name: string;
  type: OrgType;
  owner: { name: string; email: string };
  plan: string;
  peopleCount: number;
  days: number;
  members: DemoMember[];
  rotatingShifts?: boolean;
  periods?: boolean;
  eventSession?: boolean;
}

const DEMO_PASSWORD = "Demo@12345";

async function seedDemoOrg(cfg: DemoOrg, planIds: Record<string, string>) {
  const passwordHash = await hash(DEMO_PASSWORD);
  const owner = await prisma.user.upsert({
    where: { email: cfg.owner.email },
    create: { name: cfg.owner.name, email: cfg.owner.email, passwordHash },
    update: {},
  });

  const org = await createOrganization({ name: cfg.name, type: cfg.type, ownerUserId: owner.id, sampleData: false });
  if (planIds[cfg.plan]) {
    await prisma.subscription.update({ where: { orgId: org.id }, data: { planId: planIds[cfg.plan], status: "ACTIVE" } });
  }
  const groups = await prisma.group.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "asc" } });
  const settings = parseSettings(org);
  const people = await insertSamplePeople(org.id, cfg.type, groups, cfg.peopleCount);

  // Staff logins
  for (const m of cfg.members) {
    const user = await prisma.user.upsert({
      where: { email: m.email },
      create: { name: m.name, email: m.email, passwordHash },
      update: {},
    });
    const linkedPerson = m.linkFirstPerson ? people[0] : null;
    await prisma.membership.upsert({
      where: { orgId_userId: { orgId: org.id, userId: user.id } },
      create: { orgId: org.id, userId: user.id, role: m.role, status: "ACTIVE", personId: linkedPerson?.id ?? null },
      update: { role: m.role },
    });
    // Link the first person's email to the login for realism
    if (linkedPerson) {
      await prisma.person.update({ where: { id: linkedPerson.id }, data: { email: m.email } });
    }
  }

  // Assign department managers as group admins (manager membership)
  const managerMembership = await prisma.membership.findFirst({
    where: { orgId: org.id, role: { in: ["MANAGER", "TEACHER", "HR_MANAGER"] }, status: "ACTIVE" },
  });
  if (managerMembership && groups.length) {
    await prisma.groupAdmin.createMany({
      data: groups.slice(0, 2).map((g) => ({ groupId: g.id, membershipId: managerMembership.id })),
      skipDuplicates: true,
    });
  }

  // Shifts
  const shifts = await prisma.shift.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "asc" } });
  if (cfg.rotatingShifts && shifts.length >= 3) {
    const start = addDays(todayDateOnly(), -90);
    const rows = people.map((p, i) => ({
      orgId: org.id,
      personId: p.id,
      shiftId: shifts[i % 3].id,
      startDate: start,
      daysOfWeek: [] as number[],
    }));
    await prisma.shiftAssignment.createMany({ data: rows, skipDuplicates: true });
  }

  // Attendance history
  if (cfg.days > 0) {
    await generateSampleAttendance({ orgId: org.id, settings, people, type: cfg.type, days: cfg.days });
  }

  // Leave balances + requests
  const leaveTypes = await prisma.leaveType.findMany({ where: { orgId: org.id } });
  const year = new Date().getFullYear();
  if (leaveTypes.length && cfg.type !== "EVENT") {
    const balances = [];
    for (const lt of leaveTypes) {
      for (const p of people) {
        balances.push({ orgId: org.id, personId: p.id, leaveTypeId: lt.id, year, allocated: lt.annualAllowance, used: 0 });
      }
    }
    await prisma.leaveBalance.createMany({ data: balances, skipDuplicates: true });

    const lt = leaveTypes[0];
    const today = todayDateOnly();
    // Pending request (future)
    await prisma.leaveRequest.create({
      data: {
        orgId: org.id, personId: people[1].id, leaveTypeId: lt.id,
        startDate: addDays(today, 4), endDate: addDays(today, 5), days: 2,
        reason: "Family function", status: "PENDING", currentLevel: 1,
        approvals: { create: { level: 1, status: "PENDING" } },
      },
    });
    // Approved request (past) + attendance sync
    const pastStart = addDays(today, -9);
    const pastEnd = addDays(today, -8);
    const req = await prisma.leaveRequest.create({
      data: {
        orgId: org.id, personId: people[2].id, leaveTypeId: lt.id,
        startDate: pastStart, endDate: pastEnd, days: 2,
        reason: "Medical rest", status: "APPROVED", currentLevel: 1, decidedAt: new Date(),
        approvals: { create: { level: 1, status: "APPROVED", approverId: owner.id, decidedAt: new Date(), comment: "Get well soon" } },
      },
    });
    await applyApprovedLeaveToAttendance({ orgId: org.id, personId: people[2].id, startDate: pastStart, endDate: pastEnd, markedById: owner.id, leaveLabel: `Approved ${lt.name}` });
    await prisma.leaveBalance.updateMany({ where: { personId: people[2].id, leaveTypeId: lt.id, year }, data: { used: 2 } });
    // Rejected request
    await prisma.leaveRequest.create({
      data: {
        orgId: org.id, personId: people[3].id, leaveTypeId: lt.id,
        startDate: addDays(today, -20), endDate: addDays(today, -18), days: 3,
        reason: "Personal travel", status: "REJECTED", currentLevel: 1, decidedAt: new Date(),
        approvals: { create: { level: 1, status: "REJECTED", approverId: owner.id, decidedAt: new Date(), comment: "Peak workload week" } },
      },
    });
    void req;
  }

  // Open event session with QR check-ins for today
  if (cfg.eventSession) {
    const today = todayDateOnly();
    const session = await prisma.attendanceSession.create({
      data: {
        orgId: org.id,
        name: "Opening Keynote",
        kind: "EVENT",
        date: today,
        groupId: groups[0]?.id ?? null,
        startTime: "09:00",
        endTime: "11:00",
        allowQr: true,
        allowPin: true,
        qrToken: newTokenSafe(24),
        lateAfter: "09:15",
        note: "Main hall · check-in desk opens at 08:30",
        createdById: owner.id,
      },
    });
    const sched = await resolveSchedule(org.id, null, today, settings);
    const first = people.slice(0, Math.floor(people.length * 0.65));
    const now = new Date();
    const rows = [];
    for (let i = 0; i < first.length; i++) {
      const p = first[i];
      const jitter = i % 7 === 0 ? 20 + i : -10 + (i % 5);
      const checkInAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, jitter, 0, 0);
      const m = computeWorkMetrics({ checkInAt, checkOutAt: null, breakMinutes: 0, schedule: sched });
      rows.push({
        orgId: org.id, sessionId: session.id, personId: p.id, date: today,
        status: (m.isLate ? "LATE" : "PRESENT") as "LATE" | "PRESENT",
        method: "QR" as const, checkInAt, lateMinutes: m.lateMinutes,
      });
    }
    await prisma.attendanceRecord.createMany({ data: rows, skipDuplicates: true });
  }

  // Period-wise sample sessions for schools
  if (cfg.periods && groups.length) {
    const today = todayDateOnly();
    const subjects = settings.subjects.slice(0, 2);
    for (let i = 0; i < subjects.length; i++) {
      const group = groups[i % groups.length];
      const members = await prisma.personGroup.findMany({ where: { groupId: group.id }, select: { personId: true } });
      const session = await prisma.attendanceSession.create({
        data: {
          orgId: org.id,
          name: `Period ${i + 1} · ${subjects[i]}`,
          kind: "PERIOD",
          date: today,
          groupId: group.id,
          startTime: i === 0 ? "08:00" : "09:00",
          endTime: i === 0 ? "08:45" : "09:45",
          allowQr: false,
          allowPin: false,
          allowSelf: false,
          createdById: owner.id,
        },
      });
      await prisma.attendanceRecord.createMany({
        data: members.map((m, idx) => ({
          orgId: org.id, sessionId: session.id, personId: m.personId, date: today,
          status: (idx % 11 === 0 ? "ABSENT" : "PRESENT") as "ABSENT" | "PRESENT",
          method: "MANUAL" as const,
        })),
        skipDuplicates: true,
      });
    }
  }

  console.log(`  ✓ ${cfg.name} (${cfg.type}) — owner ${cfg.owner.email} · ${people.length} people · ${cfg.days} days of attendance`);
}

async function main() {
  console.log("Seeding Attendly…");
  const planIds = await seedPlans();
  await seedPlatform(planIds);
  console.log(`Plans ready: ${Object.keys(planIds).join(", ")}`);

  const demo: DemoOrg[] = [
    {
      name: "Northwind Technologies",
      type: "OFFICE",
      owner: { name: "Meera Kapoor", email: "admin@northwind.test" },
      plan: "pro",
      peopleCount: 32,
      days: 30,
      members: [
        { name: "Rohan Mehta", email: "manager@northwind.test", role: "MANAGER" },
        { name: "Priya Patel", email: "employee@northwind.test", role: "EMPLOYEE", linkFirstPerson: true },
        { name: "Farhan Khan", email: "hr@northwind.test", role: "HR_MANAGER" },
      ],
    },
    {
      name: "Greenwood High School",
      type: "SCHOOL",
      owner: { name: "Anita Deshmukh", email: "principal@greenwood.test" },
      plan: "pro",
      peopleCount: 24,
      days: 30,
      members: [
        { name: "Kavya Krishnan", email: "teacher@greenwood.test", role: "TEACHER" },
        { name: "Suresh Sharma", email: "parent@greenwood.test", role: "PARENT", linkFirstPerson: true },
      ],
      periods: true,
    },
    {
      name: "CityCare Hospital",
      type: "HOSPITAL",
      owner: { name: "Dr. Vikram Rao", email: "admin@citycare.test" },
      plan: "business",
      peopleCount: 28,
      days: 21,
      members: [{ name: "Dr. Neha Shah", email: "hr@citycare.test", role: "HR_MANAGER" }],
      rotatingShifts: true,
    },
    {
      name: "TechConf 2026",
      type: "EVENT",
      owner: { name: "Arjun Nair", email: "admin@techconf.test" },
      plan: "free",
      peopleCount: 30,
      days: 0,
      members: [{ name: "Sneha Reddy", email: "ops@techconf.test", role: "ATTENDANCE_OPERATOR" }],
      eventSession: true,
    },
  ];

  for (const cfg of demo) {
    const slug = cfg.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const exists = await prisma.organization.findUnique({ where: { slug }, select: { id: true } });
    if (exists) {
      console.log(`  · ${cfg.name} already exists, skipping`);
      continue;
    }
    await seedDemoOrg(cfg, planIds);
  }

  // A second free-plan organization to demonstrate plan limits and suspension
  const starterEmail = "owner@brightstars.test";
  const starterOwner = await prisma.user.upsert({
    where: { email: starterEmail },
    create: { name: "Tara Bose", email: starterEmail, passwordHash: await hash(DEMO_PASSWORD) },
    update: {},
  });
  const starterSlug = "bright-stars-coaching";
  if (!(await prisma.organization.findUnique({ where: { slug: starterSlug } }))) {
    const org = await createOrganization({ name: "Bright Stars Coaching", type: "COACHING_CENTER", ownerUserId: starterOwner.id, sampleData: false });
    const groups = await prisma.group.findMany({ where: { orgId: org.id } });
    const people = await insertSamplePeople(org.id, "COACHING_CENTER", groups, 12);
    await generateSampleAttendance({ orgId: org.id, settings: parseSettings(org), people, type: "COACHING_CENTER", days: 10 });
    console.log(`  ✓ Bright Stars Coaching (coaching center, Free plan) — owner ${starterEmail}`);
  }

  console.log("\nDone. Demo logins use the password: " + DEMO_PASSWORD);
  console.log("  Platform admin: " + (process.env.SUPER_ADMIN_EMAIL || "admin@attendly.local") + " / " + (process.env.SUPER_ADMIN_PASSWORD || "Admin@12345"));
  console.log("  Office owner:   admin@northwind.test · manager@northwind.test · employee@northwind.test · hr@northwind.test");
  console.log("  School owner:   principal@greenwood.test · teacher@greenwood.test · parent@greenwood.test");
  console.log("  Hospital owner: admin@citycare.test · hr@citycare.test");
  console.log("  Event owner:    admin@techconf.test · ops@techconf.test");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
