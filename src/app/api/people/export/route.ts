import { prisma } from "@/lib/prisma";
import { apiRoute, fail, requireOrgApi, assertFeature } from "@/lib/api";
import { dateKey, toCsv } from "@/lib/utils";

export const GET = apiRoute(async () => {
  const ctx = await requireOrgApi("people.view");
  try {
    assertFeature(ctx, "exports");
  } catch {
    return fail(403, "Exporting is not available on your current plan. Upgrade to Pro or higher.", { feature: "exports" }, "FEATURE_LOCKED");
  }
  const people = await prisma.person.findMany({
    where: { orgId: ctx.org.id },
    include: { groups: { include: { group: { select: { name: true } } } } },
    orderBy: { fullName: "asc" },
  });
  const columns = [
    { key: "code", label: "code" },
    { key: "fullName", label: "full_name" },
    { key: "email", label: "email" },
    { key: "phone", label: "phone" },
    { key: "designation", label: "designation" },
    { key: "department", label: "department" },
    { key: "groups", label: "groups" },
    { key: "joiningDate", label: "joining_date" },
    { key: "status", label: "status" },
  ];
  const rows = people.map((p) => ({
    code: p.code,
    fullName: p.fullName,
    email: p.email ?? "",
    phone: p.phone ?? "",
    designation: p.designation ?? "",
    department: p.department ?? "",
    groups: p.groups.map((g) => g.group.name).join("; "),
    joiningDate: p.joiningDate ? dateKey(p.joiningDate) : "",
    status: p.status,
  }));
  const csv = toCsv(columns, rows);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendly-people-${ctx.org.slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
