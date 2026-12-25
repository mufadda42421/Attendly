import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError } from "@/lib/api";
import { leaveDecisionSchema } from "@/lib/validation";
import { applyApprovedLeaveToAttendance, reverseApprovedLeaveFromAttendance } from "@/lib/attendance";
import { audit } from "@/lib/audit";
import { notifyPerson } from "@/lib/notifications";
import { dateKey } from "@/lib/utils";

export const PATCH = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi("leave.approve", { feature: "leave_management" });
  const { id } = await params;
  const data = await readJson(req, leaveDecisionSchema);
  const info = await clientInfo();

  const request = await prisma.leaveRequest.findFirst({
    where: { id, orgId: ctx.org.id },
    include: {
      person: { select: { id: true, fullName: true } },
      leaveType: true,
      approvals: { orderBy: { level: "asc" } },
    },
  });
  if (!request) throw new ApiError(404, "Leave request not found.");
  if (request.status !== "PENDING") throw new ApiError(409, `This request is already ${request.status.toLowerCase()}.`);
  if (ctx.personId && ctx.personId === request.personId) {
    throw new ApiError(403, "You cannot approve or reject your own leave request.", undefined, "FORBIDDEN");
  }

  const current = request.approvals.find((a) => a.level === request.currentLevel);
  if (!current || current.status !== "PENDING") throw new ApiError(409, "This approval step has already been decided.");
  const totalLevels = request.approvals.length;
  const now = new Date();

  if (data.decision === "REJECT") {
    await prisma.$transaction([
      prisma.leaveApproval.update({
        where: { id: current.id },
        data: { status: "REJECTED", approverId: ctx.user.id, comment: data.comment || null, decidedAt: now },
      }),
      prisma.leaveRequest.update({ where: { id: request.id }, data: { status: "REJECTED", decidedAt: now } }),
    ]);
    await notifyPerson(request.personId, {
      orgId: ctx.org.id,
      type: "LEAVE_REJECTED",
      title: "Leave request rejected",
      body: `${request.leaveType.name} (${dateKey(request.startDate)} – ${dateKey(request.endDate)}) was rejected${data.comment ? `: ${data.comment}` : "."}`,
      link: "/leave",
    });
    await audit({
      orgId: ctx.org.id,
      userId: ctx.user.id,
      actorEmail: ctx.user.email,
      action: "leave.rejected",
      entity: "LeaveRequest",
      entityId: request.id,
      meta: { person: request.person.fullName, level: current.level, comment: data.comment },
      ip: info.ip,
    });
    return ok({ ok: true, status: "REJECTED", level: current.level });
  }

  // APPROVE
  const isFinal = current.level >= totalLevels;
  await prisma.$transaction([
    prisma.leaveApproval.update({
      where: { id: current.id },
      data: { status: "APPROVED", approverId: ctx.user.id, comment: data.comment || null, decidedAt: now },
    }),
    prisma.leaveRequest.update({
      where: { id: request.id },
      data: isFinal
        ? { status: "APPROVED", decidedAt: now }
        : { currentLevel: current.level + 1 },
    }),
  ]);

  if (isFinal) {
    const year = request.startDate.getUTCFullYear();
    if (request.leaveType.annualAllowance > 0) {
      await prisma.leaveBalance.upsert({
        where: { personId_leaveTypeId_year: { personId: request.personId, leaveTypeId: request.leaveTypeId, year } },
        create: {
          orgId: ctx.org.id,
          personId: request.personId,
          leaveTypeId: request.leaveTypeId,
          year,
          allocated: request.leaveType.annualAllowance,
          used: request.days,
        },
        update: { used: { increment: request.days } },
      });
    }
    await applyApprovedLeaveToAttendance({
      orgId: ctx.org.id,
      personId: request.personId,
      startDate: request.startDate,
      endDate: request.endDate,
      markedById: ctx.user.id,
      leaveLabel: `Approved ${request.leaveType.name}`,
    });
    await notifyPerson(request.personId, {
      orgId: ctx.org.id,
      type: "LEAVE_APPROVED",
      title: "Leave approved",
      body: `${request.leaveType.name} (${dateKey(request.startDate)} – ${dateKey(request.endDate)}, ${request.days} day${request.days === 1 ? "" : "s"}) was approved. Attendance has been updated.`,
      link: "/leave",
    });
  } else {
    await notifyPerson(request.personId, {
      orgId: ctx.org.id,
      type: "LEAVE_APPLIED",
      title: "Leave request moving to next approval",
      body: `Your ${request.leaveType.name} request was approved at level ${current.level} of ${totalLevels} and is now awaiting level ${current.level + 1}.`,
      link: "/leave",
    });
  }

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "leave.approved",
    entity: "LeaveRequest",
    entityId: request.id,
    meta: { person: request.person.fullName, level: current.level, final: isFinal, comment: data.comment },
    ip: info.ip,
  });

  return ok({ ok: true, status: isFinal ? "APPROVED" : "PENDING", level: current.level, final: isFinal });
});

export const DELETE = apiRoute(async (req, { params }) => {
  const ctx = await requireOrgApi(undefined, { feature: "leave_management" });
  const { id } = await params;
  const info = await clientInfo();

  const request = await prisma.leaveRequest.findFirst({
    where: { id, orgId: ctx.org.id },
    include: { leaveType: true, person: { select: { fullName: true } } },
  });
  if (!request) throw new ApiError(404, "Leave request not found.");

  const isOwn = Boolean(ctx.personId && ctx.personId === request.personId);
  if (!isOwn && !ctx.can("leave.manage")) {
    throw new ApiError(403, "Only the requester or someone with leave management permission can cancel this request.", undefined, "FORBIDDEN");
  }
  if (request.status === "CANCELLED" || request.status === "REJECTED") {
    throw new ApiError(409, `This request is already ${request.status.toLowerCase()}.`);
  }

  if (request.status === "APPROVED") {
    const year = request.startDate.getUTCFullYear();
    if (request.leaveType.annualAllowance > 0) {
      const balance = await prisma.leaveBalance.findUnique({
        where: { personId_leaveTypeId_year: { personId: request.personId, leaveTypeId: request.leaveTypeId, year } },
      });
      if (balance) {
        await prisma.leaveBalance.update({ where: { id: balance.id }, data: { used: Math.max(0, balance.used - request.days) } });
      }
    }
    await reverseApprovedLeaveFromAttendance(ctx.org.id, request.personId, request.startDate, request.endDate);
  }

  await prisma.leaveRequest.update({
    where: { id: request.id },
    data: {
      status: "CANCELLED",
      approvals: { updateMany: { where: { status: "PENDING" }, data: { status: "CANCELLED" } } },
    },
  });

  await audit({
    orgId: ctx.org.id,
    userId: ctx.user.id,
    actorEmail: ctx.user.email,
    action: "leave.cancelled",
    entity: "LeaveRequest",
    entityId: request.id,
    meta: { person: request.person.fullName, previousStatus: request.status },
    ip: info.ip,
  });

  return ok({ ok: true });
});
