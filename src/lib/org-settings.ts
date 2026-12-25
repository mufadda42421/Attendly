import type { Organization } from "@prisma/client";
import { presetFor, type FeatureKey, type Terminology, type WorkConfig } from "./org-presets";

export interface OrgSettings {
  terminology: Terminology;
  features: Partial<Record<FeatureKey, boolean>>;
  workingHours: WorkConfig;
  attendance: {
    lowAttendanceThreshold: number;
    allowEditDays: number;
    allowFutureDates: boolean;
  };
  geofence: {
    enabled: boolean;
    lat: number | null;
    lng: number | null;
    radiusMeters: number;
  };
  leave: {
    approvalLevels: number;
  };
  subjects: string[];
  academicYear: { name: string; startDate: string; endDate: string } | null;
  notifications: {
    emailEnabled: boolean;
  };
  pinLength: number;
}

function deepMerge<T extends Record<string, unknown>>(base: T, patch: unknown): T {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === undefined) continue;
    const cur = out[k];
    if (v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur === "object" && !Array.isArray(cur)) {
      out[k] = deepMerge(cur as Record<string, unknown>, v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

export function defaultSettings(orgType: Organization["type"]): OrgSettings {
  const preset = presetFor(orgType);
  return {
    terminology: { ...preset.terminology },
    features: { ...preset.features, manual_attendance: true },
    workingHours: { ...preset.workingHours, workDays: [...preset.workingHours.workDays] },
    attendance: { lowAttendanceThreshold: 75, allowEditDays: 14, allowFutureDates: false },
    geofence: { enabled: false, lat: null, lng: null, radiusMeters: 200 },
    leave: { approvalLevels: 1 },
    subjects: preset.subjects ? [...preset.subjects] : [],
    academicYear: preset.dashboardVariant === "education"
      ? { name: academicYearName(), startDate: `${new Date().getFullYear()}-04-01`, endDate: `${new Date().getFullYear() + 1}-03-31` }
      : null,
    notifications: { emailEnabled: false },
    pinLength: 4,
  };
}

export function academicYearName(): string {
  const y = new Date().getFullYear();
  return `${y}–${String(y + 1).slice(-2)}`;
}

/** Merge stored JSON settings over type defaults, so new fields always have values. */
export function parseSettings(org: Pick<Organization, "type" | "settings">): OrgSettings {
  const defaults = defaultSettings(org.type);
  return deepMerge(defaults as unknown as Record<string, unknown>, org.settings) as unknown as OrgSettings;
}
