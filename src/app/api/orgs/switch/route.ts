import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiRoute, ok, readJson, requireUserApi, ApiError } from "@/lib/api";
import { setActiveOrg } from "@/lib/auth";

export const POST = apiRoute(async (req) => {
  const auth = await requireUserApi();
  const { orgId } = await readJson(req, z.object({ orgId: z.string().min(1) }));
  const membership = await prisma.membership.findFirst({
    where: { userId: auth.userId, orgId, status: "ACTIVE", org: { status: "ACTIVE" } },
    select: { id: true },
  });
  if (!membership) throw new ApiError(403, "You do not have access to this organization.");
  await setActiveOrg(orgId);
  return ok({ ok: true, orgId });
});
