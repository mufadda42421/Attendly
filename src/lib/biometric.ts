import "server-only";
import crypto from "node:crypto";
import { prisma } from "./prisma";
import { hashToken } from "./auth";
import { parseSettings } from "./org-settings";
import { computeWorkMetrics, ensureDailySession, resolveSchedule } from "./attendance";
import { localDateKey, toDateOnly } from "./utils";

/**
 * Biometric device integration architecture.
 *
 * Attendly does not claim to talk to every biometric terminal directly. Instead
 * it defines an adapter interface plus a real HTTP webhook: devices (or their
 * bridge software / middleware) push punches to:
 *
 *   POST /api/biometric/events
 *   Headers: X-Device-Serial: <serial>, X-Api-Key: <api key shown once at creation>
 *   Body:    { "events": [{ "personCode": "EMP-1001", "timestamp": "2026-12-25T09:02:00+05:30", "direction": "IN" }] }
 *
 * A device-specific adapter only has to convert its native payload to this
 * shape. `GenericJsonAdapter` is the built-in adapter for that webhook format.
 */

export interface BiometricPunch {
  personCode: string;
  timestamp: Date;
  direction: "IN" | "OUT";
}

export interface BiometricAdapter<TPayload = unknown> {
  name: string;
  normalize(payload: TPayload): BiometricPunch[];
}

export class GenericJsonAdapter implements BiometricAdapter<unknown> {
  name = "generic-json";
  normalize(payload: unknown): BiometricPunch[] {
    const body = payload as { events?: unknown } | null;
    const events = body && Array.isArray(body.events) ? body.events : Array.isArray(payload) ? payload : null;
    if (!events) throw new Error('Body must be { "events": [...] } or an array of punches.');
    const punches: BiometricPunch[] = [];
    for (const raw of events) {
      const e = raw as { personCode?: unknown; employeeCode?: unknown; timestamp?: unknown; direction?: unknown };
      const personCode = String(e.personCode ?? e.employeeCode ?? "").trim();
      if (!personCode) throw new Error("Each event needs a personCode.");
      const ts = e.timestamp ? new Date(String(e.timestamp)) : new Date();
      if (Number.isNaN(ts.getTime())) throw new Error(`Invalid timestamp for ${personCode}.`);
      const dir = String(e.direction ?? "IN").toUpperCase();
      if (dir !== "IN" && dir !== "OUT") throw new Error(`Invalid direction for ${personCode}: use IN or OUT.`);
      punches.push({ personCode, timestamp: ts, direction: dir });
    }
    if (punches.length > 5000) throw new Error("Too many events in one request (max 5000).");
    return punches;
  }
}

export function generateDeviceApiKey(): { apiKey: string; apiKeyHash: string } {
  const apiKey = `bio_${crypto.randomBytes(24).toString("base64url")}`;
  return { apiKey, apiKeyHash: hashToken(apiKey) };
}

export function hashDeviceApiKey(apiKey: string): string {
  return hashToken(apiKey);
}

export interface PunchResult {
  personCode: string;
  direction: "IN" | "OUT";
  status: "recorded" | "duplicate" | "unknown_person" | "error";
  message?: string;
  time?: string;
}

/** Apply biometric punches to attendance records. Duplicate punches are ignored. */
export async function ingestBiometricPunches(orgId: string, punches: BiometricPunch[]): Promise<PunchResult[]> {
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org) throw new Error("Organization not found");
  const settings = parseSettings(org);
  const results: PunchResult[] = [];

  for (const p of punches) {
    try {
      const person = await prisma.person.findFirst({
        where: { orgId, code: { equals: p.personCode.trim(), mode: "insensitive" } },
      });
      if (!person) {
        results.push({ personCode: p.personCode, direction: p.direction, status: "unknown_person" });
        continue;
      }
      const date = toDateOnly(localDateKey(p.timestamp));
      const session = await ensureDailySession(orgId, date);
      const existing = await prisma.attendanceRecord.findUnique({
        where: { sessionId_personId: { sessionId: session.id, personId: person.id } },
      });
      const schedule = await resolveSchedule(orgId, person.id, date, settings);

      if (p.direction === "IN") {
        if (existing?.checkInAt) {
          results.push({ personCode: p.personCode, direction: "IN", status: "duplicate", message: "Already checked in for this date." });
          continue;
        }
        const metrics = computeWorkMetrics({ checkInAt: p.timestamp, checkOutAt: null, breakMinutes: 0, schedule });
        const status = metrics.isLate ? "LATE" : "PRESENT";
        const data = {
          status: status as "LATE" | "PRESENT",
          method: "BIOMETRIC" as const,
          checkInAt: p.timestamp,
          lateMinutes: metrics.lateMinutes,
        };
        await prisma.attendanceRecord.upsert({
          where: { sessionId_personId: { sessionId: session.id, personId: person.id } },
          create: { orgId, sessionId: session.id, personId: person.id, date, ...data },
          update: data,
        });
        results.push({ personCode: p.personCode, direction: "IN", status: "recorded", time: p.timestamp.toISOString() });
      } else {
        if (!existing?.checkInAt) {
          results.push({ personCode: p.personCode, direction: "OUT", status: "error", message: "No check-in found for this date." });
          continue;
        }
        if (existing.checkOutAt) {
          results.push({ personCode: p.personCode, direction: "OUT", status: "duplicate", message: "Already checked out for this date." });
          continue;
        }
        const metrics = computeWorkMetrics({
          checkInAt: existing.checkInAt,
          checkOutAt: p.timestamp,
          breakMinutes: existing.breakMinutes,
          schedule,
          overtimeThresholdMinutes: schedule.overtimeThresholdMinutes,
        });
        await prisma.attendanceRecord.update({
          where: { id: existing.id },
          data: {
            checkOutAt: p.timestamp,
            workedMinutes: metrics.workedMinutes,
            overtimeMinutes: metrics.overtimeMinutes,
            earlyLeaveMinutes: metrics.earlyLeaveMinutes,
          },
        });
        results.push({ personCode: p.personCode, direction: "OUT", status: "recorded", time: p.timestamp.toISOString() });
      }
    } catch (e) {
      results.push({ personCode: p.personCode, direction: p.direction, status: "error", message: e instanceof Error ? e.message : "Unknown error" });
    }
  }
  return results;
}
