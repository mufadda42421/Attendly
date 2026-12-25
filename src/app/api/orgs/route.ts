import { apiRoute, ok, readJson, requireUserApi, clientInfo } from "@/lib/api";
import { onboardingSchema } from "@/lib/validation";
import { createOrganization } from "@/lib/org-create";
import { setActiveOrg } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { ApiError } from "@/lib/api";

import { getAuth } from "@/lib/auth";
import { listUserOrgs } from "@/lib/org";

export const GET = apiRoute(async () => {
  const auth = await getAuth();
  if (!auth) throw new ApiError(401, "Sign in required");
  const orgs = await listUserOrgs(auth.userId);
  return ok({ orgs });
});

export const POST = apiRoute(async (req) => {
  const auth = await requireUserApi();
  const info = await clientInfo();
  const rl = rateLimit(`create-org:${auth.userId}`, 8, 60 * 60 * 1000);
  if (!rl.ok) throw new ApiError(429, "You have created too many organizations recently. Try again later.");

  const data = await readJson(req, onboardingSchema);
  const org = await createOrganization({
    name: data.name,
    type: data.type,
    ownerUserId: auth.userId,
    sampleData: data.sampleData,
  });
  await setActiveOrg(org.id);
  await audit({
    orgId: org.id,
    userId: auth.userId,
    actorEmail: auth.user.email,
    action: "org.created",
    entity: "Organization",
    entityId: org.id,
    meta: { name: org.name, type: org.type, sampleData: data.sampleData },
    ip: info.ip,
  });
  return ok({ orgId: org.id, slug: org.slug, name: org.name }, 201);
});
