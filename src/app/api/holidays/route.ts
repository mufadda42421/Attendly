import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireOrgApi, clientInfo, ApiError, assertFeature } from "@/lib/api";
import { holidaySchema } from "@/lib/validation";
import { toDateOnly } from "@/lib/utils";
import { audit } from "@/lib/audit";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi();
  const holidays = await prisma.holiday.findMany({ where: { orgId: ctx.org.id }, orderBy: { date: "asc" } });
  return ok({ holidays });
});

export const POST = apiRoute(async (req) => {
  const ctx = await requireOrgApi("holidays.manage");
  assertFeature(ctx, "shifts_scheduling");
  const data = await readJson(req, holidaySchema);
  const info = await clientInfo();
  const date = toDateOnly(data.date);
  const dup = await prisma.holiday.findFirst({ where: { orgId: ctx.org.id, date, name: data.name } });
  if (dup) throw new ApiError(409, "This holiday already exists.");
  const holiday = await prisma.holiday.create({
    data: { orgId: ctx.org.id, name: data.name, date, recurring: data.recurring, description: data.description || null },
  });
  await audit({ orgId: ctx.org.id, userId: ctx.user.id, actorEmail: ctx.user.email, action: "holiday.created", entity: "Holiday", entityId: holiday.id, meta: { name: holiday.name, date: data.date }, ip: info.ip });
  return ok({ ok: true, holiday }, 201);
});
