import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { leaveRequestSchema } from "@/lib/validation";
import { dateKey, toDateOnly } from "@/lib/utils";
import { applyApprovedLeaveToAttendance } from "@/lib/attendance";
import { audit } from "@/lib/audit";
import { notifyPerson, notifyUser } from "@/lib/notifications";

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi(undefined, { feature: "leave_management" });
  const data = await readJson(req, leaveRequestSchema);
  const info = await clientInfo();

  const personId = data.personId && data.personId !== ctx.personId ? data.personId : ctx.personId;
  if (!personId) throw new ApiError(400, "Your account is not linked to a person profile, so leave cannot be applied for.", undefined, "NO_PERSON");
  const onBehalf = personId !== ctx.personId;
  if (onBehalf && !ctx.can("leave.approve") && !ctx.can("leave.manage")) {
    throw new ApiError(403, "You can only apply for your own leave.", undefined, "FORBIDDEN");
  }
  if (!onBehalf && !ctx.can("leave.apply")) {
    throw new ApiError(403, "You do not have permission to apply for leave.", undefined, "FORBIDDEN");
  }

  const person = await prisma.person.findFirst({ where: { id: personId, orgId: ctx.org.id } });
  if (!person) throw new ApiError(404, "Person not found.");
  const type = await prisma.leaveType.findFirst({ where: { id: data.leaveTypeId, orgId: ctx.org.id } });
  if (!type) throw new ApiError(422, "Leave type not found.");
  if (!type.isActive) throw new ApiError(422, "This leave type is no longer available.");

  const startDate = toDateOnly(data.startDate);
  const endDate = toDateOnly(data.endDate);
  if (endDate.getTime() < startDate.getTime()) throw new ApiError(422, "The end date must be on or after the start date.");
  if (data.halfDay && startDate.getTime() !== endDate.getTime()) throw new ApiError(422, "A half day must start and end on the same date.");
  const days = data.halfDay ? 0.5 : Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1;

  // Overlap check
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      orgId: ctx.org.id,
      personId,
      status: { in: ["PENDING", "APPROVED"] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
    select: { id: true },
  });
  if (overlap) throw new ApiError(409, "This person already has a pending or approved leave request that overlaps these dates.");

  const year = startDate.getUTCFullYear();
  let balanceId: string | null = null;
  if (type.annualAllowance > 0) {
    let balance = await prisma.leaveBalance.findUnique({
      where: { personId_leaveTypeId_year: { personId, leaveTypeId: type.id, year } },
    });
    if (!balance) {
      balance = await prisma.leaveBalance.create({
        data: { orgId: ctx.org.id, personId, leaveTypeId: type.id, year, allocated: type.annualAllowance, used: 0 },
      });
    }
    const available = balance.allocated - balance.used;
    if (days > available) {
      throw new ApiError(422, `Insufficient ${type.name} balance: ${available} day(s) available, ${days} requested.`);
    }
    balanceId = balance.id;
  }
  void balanceId;

  const levels = Math.max(1, Math.min(3, ctx.settings.leave.approvalLevels));
  const autoApprove = !type.requiresApproval;

  const request = await prisma.leaveRequest.create({
    data: {
      orgId: ctx.org.id,
      personId,
      leaveTypeId: type.id,
      startDate,
      endDate,
      days,
      halfDay: Boolean(data.halfDay),
      reason: data.reason || null,
      status: autoApprove ? "APPROVED" : "PENDING",
      currentLevel: 1,
      decidedAt: autoApprove ? new Date() : null,
      approvals: autoApprove
        ? { create: { level: 1, status: "APPROVED", approverId: ctx.user.id, decidedAt: new Date(), comment: "Auto-approved (no approval required)" } }
        : { create: Array.from({ length: levels }, (_, i) => ({ level: i + 1, status: "PENDING" as const })) },
    },
  });

  if (autoApprove) {
    if (type.annualAllowance > 0) {
      await prisma.leaveBalance.update({
        where: { personId_leaveTypeId_year: { personId, leaveTypeId: type.id, year } },
        data: { used: { increment: days } },
      });
    }
    await applyApprovedLeaveToAttendance({
      orgId: ctx.org.id,
      personId,
      startDate,
      endDate,
      markedById: ctx.user.id,
      leaveLabel: `Approved ${type.name}`,
    });
    await notifyPerson(personId, {
      orgId: ctx.org.id,
      type: "LEAVE_APPROVED",
      title: "Leave approved",
      body: `${type.name} from ${dateKey(startDate)} to ${dateKey(endDate)} (${days} day${days === 1 ? "" : "s"}) was approved automatically.`,
      link: "/leave",
    });
  } else {
    // Notify approvers
    const approvers = await prisma.membership.findMany({
      where: {
        orgId: ctx.org.id,
        status: "ACTIVE",
        userId: { not: null },
        role: { in: ["OWNER", "ADMIN", "MANAGER", "HR_MANAGER"] },
        NOT: { userId: ctx.user.id },
      },
      select: { userId: true },
      take: 10,
    });
    for (const a of approvers) {
      if (!a.userId) continue;
      await notifyUser({
        orgId: ctx.org.id,
        userId: a.userId,
        type: "LEAVE_APPLIED",
        title: "New leave request",
        body: `${person.fullName} requested ${days} day(s) of ${type.name} (${dateKey(startDate)} – ${dateKey(endDate)}).`,
        link: "/leave?tab=approvals",
      });
    }
  }

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "leave.applied",
    entity: "LeaveRequest",
    entityId: request.id,
    meta: { person: person.fullName, type: type.name, days, start: dateKey(startDate), end: dateKey(endDate), autoApprove },
    ip: info.ip,
  });

  return ok({ ok: true, id: request.id, status: request.status, days }, 201);
});

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi(undefined, { feature: "leave_management" });
  const where = ctx.can("leave.approve") || ctx.can("leave.manage") ? { orgId: ctx.org.id } : { orgId: ctx.org.id, personId: ctx.personId ?? "__none__" };
  const requests = await prisma.leaveRequest.findMany({
    where,
    include: {
      person: { select: { id: true, fullName: true, code: true } },
      leaveType: { select: { name: true, color: true } },
      approvals: { orderBy: { level: "asc" }, include: { approver: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return ok({ requests });
});
