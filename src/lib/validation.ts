import { z } from "zod";
import type { OrgType } from "@prisma/client";
import { ORG_TYPES } from "./org-presets";

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(160);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(100, "Password is too long")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/[0-9]/, "Password must contain a number");

export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD date format");
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the HH:mm time format");
const optionalTime = z.union([timeSchema, z.literal("")]).optional();
const optionalDate = z.union([dateKeySchema, z.literal("")]).optional();
const optionalText = (max = 200) => z.string().trim().max(max).optional().or(z.literal(""));
const optionalEmail = z.union([emailSchema, z.literal("")]).optional();
const nullableNumber = z.union([z.coerce.number(), z.null()]).optional();

// ─── Auth ───────────────────────────────────────────────────────────────────

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(80),
  email: emailSchema,
  password: passwordSchema,
  inviteToken: z.string().optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(100),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

export const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  avatarUrl: z.union([z.string().url(), z.literal("")]).optional(),
});

// ─── Organization ───────────────────────────────────────────────────────────

export const orgTypeSchema = z.enum(ORG_TYPES as [OrgType, ...OrgType[]]);

export const onboardingSchema = z.object({
  name: z.string().trim().min(2, "Enter your organization name").max(80),
  type: orgTypeSchema,
  sampleData: z.boolean().optional().default(true),
});

export const orgSettingsUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  logoUrl: z.union([z.string().url(), z.literal("")]).optional(),
  settings: z
    .object({
      terminology: z
        .object({
          person: z.string().trim().min(1).max(30),
          people: z.string().trim().min(1).max(30),
          group: z.string().trim().min(1).max(30),
          groups: z.string().trim().min(1).max(30),
          identifier: z.string().trim().min(1).max(30),
          designation: z.string().trim().min(1).max(30),
          groupPlaceholder: z.string().trim().min(1).max(60),
        })
        .partial()
        .optional(),
      features: z.record(z.string(), z.boolean()).optional(),
      workingHours: z
        .object({
          start: timeSchema,
          end: timeSchema,
          breakMinutes: z.coerce.number().int().min(0).max(480),
          graceMinutes: z.coerce.number().int().min(0).max(240),
          overtimeThresholdMinutes: z.coerce.number().int().min(0).max(1440),
          workDays: z.array(z.coerce.number().int().min(0).max(6)).max(7),
        })
        .partial()
        .optional(),
      attendance: z
        .object({
          lowAttendanceThreshold: z.coerce.number().int().min(0).max(100),
          allowEditDays: z.coerce.number().int().min(0).max(365),
          allowFutureDates: z.boolean(),
        })
        .partial()
        .optional(),
      geofence: z
        .object({
          enabled: z.boolean(),
          lat: z.union([z.coerce.number().min(-90).max(90), z.null()]),
          lng: z.union([z.coerce.number().min(-180).max(180), z.null()]),
          radiusMeters: z.coerce.number().int().min(10).max(50000),
        })
        .partial()
        .optional(),
      leave: z.object({ approvalLevels: z.coerce.number().int().min(1).max(3) }).partial().optional(),
      subjects: z.array(z.string().trim().min(1).max(60)).max(100).optional(),
      academicYear: z
        .object({ name: z.string().trim().min(1).max(40), startDate: dateKeySchema, endDate: dateKeySchema })
        .nullable()
        .optional(),
      notifications: z.object({ emailEnabled: z.boolean() }).partial().optional(),
      pinLength: z.coerce.number().int().min(4).max(8).optional(),
    })
    .optional(),
});

export const rolePermissionsSchema = z.object({
  // map of role -> permission list; validated against known values in the route
  role: z.string().min(1),
  permissions: z.array(z.string()),
});

export const memberAddSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(2, "Enter a name").max(80),
  role: z.enum(["ADMIN", "MANAGER", "TEACHER", "HR_MANAGER", "ATTENDANCE_OPERATOR", "EMPLOYEE", "STUDENT", "PARENT", "VIEWER"]),
  personId: z.union([z.string(), z.null()]).optional(),
});

export const memberUpdateSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "MANAGER", "TEACHER", "HR_MANAGER", "ATTENDANCE_OPERATOR", "EMPLOYEE", "STUDENT", "PARENT", "VIEWER"]).optional(),
  status: z.enum(["ACTIVE", "INVITED", "SUSPENDED"]).optional(),
  personId: z.union([z.string(), z.null()]).optional(),
  permissions: z.array(z.string()).optional(),
});

// ─── People & groups ────────────────────────────────────────────────────────

export const personCreateSchema = z.object({
  fullName: z.string().trim().min(2, "Enter a full name").max(120),
  code: optionalText(40),
  email: optionalEmail,
  phone: optionalText(30),
  avatarUrl: z.union([z.string().url(), z.literal("")]).optional(),
  designation: optionalText(80),
  department: optionalText(80),
  joiningDate: optionalDate,
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  groupIds: z.array(z.string()).max(20).optional(),
  primaryGroupId: z.union([z.string(), z.null()]).optional(),
  pin: z.union([z.string().regex(/^\d{4,8}$/, "PIN must be 4 to 8 digits"), z.literal("")]).optional(),
  customData: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
});

export const personUpdateSchema = personCreateSchema.partial();

export const groupRulesSchema = z
  .object({
    lateAfter: z.union([timeSchema, z.literal("")]).optional(),
    attendanceMethod: z.enum(["ANY", "MANUAL", "QR", "PIN", "SELF"]).optional(),
    workDays: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
  })
  .partial();

export const groupSchema = z.object({
  name: z.string().trim().min(1, "Enter a group name").max(80),
  code: optionalText(30),
  type: optionalText(30),
  description: optionalText(300),
  parentId: z.union([z.string(), z.null()]).optional(),
  adminMembershipIds: z.array(z.string()).max(20).optional(),
  latitude: nullableNumber,
  longitude: nullableNumber,
  radiusMeters: z.union([z.coerce.number().int().min(10).max(50000), z.null()]).optional(),
  isActive: z.boolean().optional(),
  rules: groupRulesSchema.optional(),
});

// ─── Attendance ─────────────────────────────────────────────────────────────

export const attendanceStatusSchema = z.enum([
  "PRESENT",
  "ABSENT",
  "LATE",
  "HALF_DAY",
  "ON_LEAVE",
  "EXCUSED",
  "REMOTE",
]);

export const attendanceMarkSchema = z.object({
  date: dateKeySchema,
  entries: z
    .array(
      z.object({
        personId: z.string().min(1),
        status: attendanceStatusSchema,
        note: z.string().trim().max(300).optional(),
      }),
    )
    .min(1, "No attendance entries to save")
    .max(3000),
});

export const attendanceEditSchema = z.object({
  status: attendanceStatusSchema.optional(),
  note: z.union([z.string().trim().max(300), z.null()]).optional(),
  checkInAt: z.union([z.string().datetime({ offset: true }), z.null()]).optional(),
  checkOutAt: z.union([z.string().datetime({ offset: true }), z.null()]).optional(),
  isRemote: z.boolean().optional(),
  breakMinutes: z.coerce.number().int().min(0).max(720).optional(),
  method: z.enum(["MANUAL", "QR", "PIN", "SELF", "BIOMETRIC", "LOCATION", "IMPORT", "SYSTEM"]).optional(),
});

export const sessionSchema = z.object({
  name: z.string().trim().min(2, "Enter a session name").max(100),
  kind: z.enum(["DAILY", "PERIOD", "EVENT", "SHIFT"]).default("EVENT"),
  date: dateKeySchema,
  groupId: z.union([z.string(), z.null()]).optional(),
  startTime: optionalTime,
  endTime: optionalTime,
  allowQr: z.boolean().default(true),
  allowPin: z.boolean().default(true),
  allowSelf: z.boolean().default(false),
  allowLocation: z.boolean().default(false),
  qrValidityMinutes: z.coerce.number().int().min(0).max(43200).default(0),
  lateAfter: optionalTime,
  note: optionalText(300),
  latitude: nullableNumber,
  longitude: nullableNumber,
  radiusMeters: z.union([z.coerce.number().int().min(10).max(50000), z.null()]).optional(),
});

export const sessionUpdateSchema = z.object({
  status: z.enum(["OPEN", "CLOSED"]).optional(),
  extendMinutes: z.coerce.number().int().min(1).max(43200).optional(),
  allowQr: z.boolean().optional(),
  allowPin: z.boolean().optional(),
  allowSelf: z.boolean().optional(),
  allowLocation: z.boolean().optional(),
  name: z.string().trim().min(2).max(100).optional(),
});

export const qrCheckinSchema = z.object({
  token: z.string().min(10).max(200),
  personCode: z.string().trim().min(1, "Enter your ID").max(40),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const pinCheckinSchema = z.object({
  orgSlug: z.string().trim().min(1, "Enter the organization code").max(80),
  personCode: z.string().trim().min(1, "Enter your ID").max(40),
  pin: z.string().regex(/^\d{4,8}$/, "PIN must be 4 to 8 digits"),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const selfActionSchema = z.object({
  action: z.enum(["in", "out", "break_start", "break_end"]),
  wfh: z.boolean().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const selfPinSchema = z.object({
  pin: z.union([z.string().regex(/^\d{4,8}$/, "PIN must be 4 to 8 digits"), z.literal("")]),
});

// ─── Schedule ───────────────────────────────────────────────────────────────

export const shiftSchema = z.object({
  name: z.string().trim().min(2, "Enter a shift name").max(60),
  startTime: timeSchema,
  endTime: timeSchema,
  breakMinutes: z.coerce.number().int().min(0).max(240).default(30),
  graceMinutes: z.coerce.number().int().min(0).max(120).default(10),
  workDays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Pick at least one work day"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#16a34a"),
  isActive: z.boolean().default(true),
});

export const shiftAssignmentSchema = z.object({
  shiftId: z.string().min(1),
  personIds: z.array(z.string().min(1)).min(1, "Select at least one person"),
  startDate: dateKeySchema,
  endDate: z.union([dateKeySchema, z.null()]).optional(),
  daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
});

export const holidaySchema = z.object({
  name: z.string().trim().min(2, "Enter a holiday name").max(80),
  date: dateKeySchema,
  recurring: z.boolean().optional().default(false),
  description: optionalText(200),
});

// ─── Leave ──────────────────────────────────────────────────────────────────

export const leaveTypeSchema = z.object({
  name: z.string().trim().min(2, "Enter a leave type name").max(60),
  code: z.string().trim().regex(/^[A-Z0-9_]{2,12}$/, "Use 2–12 uppercase letters, numbers or _"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#16a34a"),
  annualAllowance: z.coerce.number().min(0).max(365).default(0),
  isPaid: z.boolean().default(true),
  requiresApproval: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const leaveRequestSchema = z.object({
  personId: z.string().optional(),
  leaveTypeId: z.string().min(1, "Select a leave type"),
  startDate: dateKeySchema,
  endDate: dateKeySchema,
  halfDay: z.boolean().optional().default(false),
  reason: optionalText(500),
});

export const leaveDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  comment: optionalText(300),
});

// ─── Custom fields & platform ───────────────────────────────────────────────

export const customFieldSchema = z.object({
  name: z.string().trim().min(1, "Enter a field name").max(60),
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,29}$/, "Use lowercase letters, numbers and _ (start with a letter)"),
  type: z.enum(["TEXT", "NUMBER", "DATE", "SELECT", "BOOLEAN"]).default("TEXT"),
  options: z.array(z.string().trim().min(1).max(60)).max(50).optional().default([]),
  required: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const planUpdateSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  description: z.string().trim().max(300).optional(),
  priceMonthly: z.coerce.number().int().min(0).optional(),
  priceYearly: z.coerce.number().int().min(0).optional(),
  limits: z
    .object({
      maxPeople: z.coerce.number().int().min(-1),
      maxGroups: z.coerce.number().int().min(-1),
      maxMembers: z.coerce.number().int().min(-1),
      maxAdmins: z.coerce.number().int().min(-1),
      maxBranches: z.coerce.number().int().min(-1),
    })
    .partial()
    .optional(),
  features: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
  isPublic: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
});

export const platformOrgUpdateSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  suspendedReason: optionalText(300),
  planId: z.string().optional(),
  subscriptionStatus: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED", "SUSPENDED"]).optional(),
});

export const platformSettingsSchema = z.object({
  key: z.string().min(1).max(60),
  value: z.record(z.string(), z.unknown()),
});
