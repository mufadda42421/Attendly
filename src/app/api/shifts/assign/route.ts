import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { shiftAssignmentSchema } from "@/lib/validation";
import { toDateOnly } from "@/lib/utils";
import { audit } from "@/lib/audit";

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("shifts.manage");
  assertFeature(ctx, "shifts_scheduling");
  const data = await readJson(req, shiftAssignmentSchema);
  const info = await clientInfo();

  const shift = await prisma.shift.findFirst({ where: { id: data.shiftId, orgId: ctx.org.id } });
  if (!shift) throw new ApiError(422, "Shift not found.");
  const personIds = Array.from(new Set(data.personIds));
  const validPeople = await prisma.person.count({ where: { orgId: ctx.org.id, id: { in: personIds } } });
  if (validPeople !== personIds.length) throw new ApiError(422, "One or more selected people are invalid.");

  const startDate = toDateOnly(data.startDate);
  const endDate = data.endDate ? toDateOnly(data.endDate) : null;
  if (endDate && endDate.getTime() < startDate.getTime()) throw new ApiError(422, "End date must be on or after the start date.");

  // Replace overlapping/future assignments for these people so each person has one schedule per day.
  await prisma.shiftAssignment.deleteMany({
    where: {
      orgId: ctx.org.id,
      personId: { in: personIds },
      OR: [{ endDate: null }, { endDate: { gte: startDate } }],
    },
  });
  const days = Array.from(new Set(data.daysOfWeek ?? [])).sort();
  const created = await prisma.shiftAssignment.createMany({
    data: personIds.map((personId) => ({ orgId: ctx.org.id, personId, shiftId: shift.id, startDate, endDate, daysOfWeek: days })),
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "shift.assigned",
    entity: "Shift",
    entityId: shift.id,
    meta: { shift: shift.name, people: personIds.length, startDate: data.startDate, endDate: data.endDate ?? null, days },
    ip: info.ip,
  });

  return ok({ ok: true, assigned: created.count }, 201);
});
