import type { Role } from "@prisma/client";

export const PERMISSIONS = [
  "org.manage",
  "org.members",
  "org.settings",
  "org.billing",
  "org.audit",
  "people.view",
  "people.create",
  "people.update",
  "people.delete",
  "people.import",
  "groups.view",
  "groups.manage",
  "attendance.view",
  "attendance.mark",
  "attendance.edit",
  "attendance.delete",
  "attendance.sessions",
  "self.attendance",
  "leave.view",
  "leave.apply",
  "leave.approve",
  "leave.manage",
  "reports.view",
  "reports.export",
  "shifts.manage",
  "holidays.manage",
  "settings.custom_fields",
  "settings.integrations",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

const VIEW_ONLY: Permission[] = ["people.view", "groups.view", "attendance.view", "leave.view", "reports.view"];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL,
  ADMIN: ALL.filter((p) => p !== "org.billing"),
  MANAGER: [
    "people.view",
    "people.create",
    "people.update",
    "groups.view",
    "attendance.view",
    "attendance.mark",
    "attendance.edit",
    "attendance.sessions",
    "leave.view",
    "leave.apply",
    "leave.approve",
    "reports.view",
    "reports.export",
  ],
  TEACHER: [
    "people.view",
    "groups.view",
    "attendance.view",
    "attendance.mark",
    "attendance.edit",
    "attendance.sessions",
    "leave.view",
    "leave.apply",
    "reports.view",
    "reports.export",
  ],
  HR_MANAGER: [
    "people.view",
    "people.create",
    "people.update",
    "people.delete",
    "people.import",
    "groups.view",
    "groups.manage",
    "attendance.view",
    "attendance.mark",
    "attendance.edit",
    "leave.view",
    "leave.apply",
    "leave.approve",
    "leave.manage",
    "reports.view",
    "reports.export",
    "shifts.manage",
    "holidays.manage",
    "settings.custom_fields",
  ],
  ATTENDANCE_OPERATOR: [
    "people.view",
    "groups.view",
    "attendance.view",
    "attendance.mark",
    "attendance.edit",
    "attendance.sessions",
    "reports.view",
  ],
  EMPLOYEE: ["self.attendance", "leave.apply", "leave.view"],
  STUDENT: ["self.attendance", "leave.apply", "leave.view"],
  PARENT: ["leave.view"],
  VIEWER: VIEW_ONLY,
};

export const ROLE_META: Record<Role, { label: string; description: string }> = {
  OWNER: { label: "Organization Owner", description: "Full control, including billing and organization deletion." },
  ADMIN: { label: "Organization Admin", description: "Manages people, groups, attendance, leave and settings." },
  MANAGER: { label: "Manager", description: "Marks attendance, approves leave and views reports for the organization." },
  TEACHER: { label: "Teacher", description: "Marks attendance for classes and views class reports." },
  HR_MANAGER: { label: "HR Manager", description: "Manages people, leave, shifts, holidays and reports." },
  ATTENDANCE_OPERATOR: { label: "Attendance Operator", description: "Marks and corrects attendance, runs QR/PIN sessions." },
  EMPLOYEE: { label: "Employee", description: "Self check-in, own attendance history and leave applications." },
  STUDENT: { label: "Student", description: "Self check-in, own attendance history and leave applications." },
  PARENT: { label: "Parent", description: "Views the attendance and leave of a linked child." },
  VIEWER: { label: "Viewer", description: "Read-only access to attendance and reports." },
};

export const ASSIGNABLE_ROLES: Role[] = [
  "ADMIN",
  "MANAGER",
  "TEACHER",
  "HR_MANAGER",
  "ATTENDANCE_OPERATOR",
  "EMPLOYEE",
  "STUDENT",
  "PARENT",
  "VIEWER",
];

export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  { label: "Organization", permissions: ["org.manage", "org.members", "org.settings", "org.billing", "org.audit"] },
  {
    label: "People",
    permissions: ["people.view", "people.create", "people.update", "people.delete", "people.import"],
  },
  { label: "Groups", permissions: ["groups.view", "groups.manage"] },
  {
    label: "Attendance",
    permissions: [
      "attendance.view",
      "attendance.mark",
      "attendance.edit",
      "attendance.delete",
      "attendance.sessions",
      "self.attendance",
    ],
  },
  { label: "Leave", permissions: ["leave.view", "leave.apply", "leave.approve", "leave.manage"] },
  { label: "Reports", permissions: ["reports.view", "reports.export"] },
  { label: "Schedule", permissions: ["shifts.manage", "holidays.manage"] },
  { label: "Settings", permissions: ["settings.custom_fields", "settings.integrations"] },
];

/** Effective permission check for a membership, honoring per-org role overrides and extra grants. */
export function can(
  role: Role,
  extraPermissions: string[] = [],
  roleOverrides: Partial<Record<string, string[]>> | null | undefined,
  permission: Permission,
): boolean {
  const override = roleOverrides?.[role];
  const base = Array.isArray(override) ? (override as Permission[]) : ROLE_PERMISSIONS[role] ?? [];
  return base.includes(permission) || extraPermissions.includes(permission);
}

export function permissionsFor(
  role: Role,
  extraPermissions: string[] = [],
  roleOverrides?: Partial<Record<string, string[]>> | null,
): Permission[] {
  const override = roleOverrides?.[role];
  const base = Array.isArray(override) ? (override as Permission[]) : ROLE_PERMISSIONS[role] ?? [];
  return Array.from(new Set([...base, ...(extraPermissions as Permission[])]));
}
