import { getAuth } from "@/lib/auth";
import { getOptionalOrgContext, listUserOrgs } from "@/lib/org";
import { AppShell } from "@/components/app-shell";
import { redirect } from "next/navigation";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  const ctx = await getOptionalOrgContext();
  if (!ctx && !auth.user.isPlatformAdmin) redirect("/onboarding");

  const orgs = await listUserOrgs(auth.userId);
  const role = ctx?.membership.role ?? "OWNER";
  const org = ctx
    ? { id: ctx.org.id, name: ctx.org.name, type: ctx.org.type }
    : { id: "platform", name: "Attendly Platform", type: "OTHER" };
  const personId = ctx?.personId ?? null;
  const settings = ctx?.settings ?? { terminology: { people: "People", groups: "Groups" } };

  return (
    <AppShell org={org} orgs={orgs.map((o) => ({ id: o.id, name: o.name, type: o.type, role: o.role }))} user={{ id: auth.user.id, name: auth.user.name, email: auth.user.email }} role={role} personId={personId} settings={settings}>
      {children}
    </AppShell>
  );
}