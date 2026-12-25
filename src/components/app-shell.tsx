"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client";
import { presetFor } from "@/lib/org-presets";
import { Logo } from "@/components/logo";
import { OrgIcon } from "@/components/org-icon";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/attendance", label: "Attendance", icon: "ClipboardCheck" },
  { href: "/people", label: "People", icon: "Users" },
  { href: "/groups", label: "Groups", icon: "Layers" },
  { href: "/leave", label: "Leave", icon: "CalendarOff" },
  { href: "/schedule", label: "Schedule", icon: "Calendar" },
  { href: "/reports", label: "Reports", icon: "BarChart3" },
  { href: "/settings", label: "Settings", icon: "Settings" },
];

import * as Lucide from "lucide-react";

export function AppShell({
  org,
  orgs,
  user,
  role,
  personId,
  settings,
  children,
}: {
  org: { id: string; name: string; type: string };
  orgs: { id: string; name: string; type: string; role: string }[];
  user: { id: string; name: string; email: string };
  role: string;
  personId: string | null;
  settings: { terminology: { people: string; groups: string } };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);

  const preset = presetFor(org.type);
  const Icon = (name: string) => {
    const C = (Lucide as unknown as Record<string, any>)[name];
    return C ? <C className="h-4 w-4" /> : null;
  };

  async function switchOrg(id: string) {
    try {
      await api("/api/orgs/switch", { method: "POST", body: { orgId: id } });
      router.refresh();
      setOrgMenuOpen(false);
    } catch (err) {
      toast.error("Could not switch organization", errorMessage(err));
    }
  }

  async function logout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {}
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-border bg-sidebar transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between px-5 py-4">
            <Logo href="/dashboard" subtitle={org.name} />
            <button
              type="button"
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent lg:hidden"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <Lucide.X className="h-4 w-4" />
            </button>
          </div>
          <div className="px-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setOrgMenuOpen((v) => !v)}
                className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  <OrgIcon name={preset.icon} className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{org.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{preset.label}</span>
                </span>
                <Lucide.ChevronDown className="h-4 w-4 text-muted-foreground" />
              </button>
              {orgMenuOpen ? (
                <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-border bg-card shadow-xl">
                  <div className="max-h-64 overflow-y-auto p-1.5">
                    {orgs.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => switchOrg(o.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent ${
                          o.id === org.id ? "bg-accent" : ""
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{o.name}</span>
                        <span className="text-xs text-muted-foreground">{o.role}</span>
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-border p-1.5">
                    <Link
                      href="/onboarding"
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-primary hover:bg-accent"
                      onClick={() => setOrgMenuOpen(false)}
                    >
                      <Lucide.Plus className="h-4 w-4" /> New organization
                    </Link>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          <nav className="mt-4 flex-1 space-y-0.5 px-3">
            {NAV.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-foreground/80 hover:bg-accent hover:text-foreground"
                  }`}
                >
                  {Icon(item.icon)}
                  {item.label}
                </Link>
              );
            })}
            {role === "OWNER" || role === "ADMIN" ? (
              <Link
                href="/platform"
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname.startsWith("/platform")
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/80 hover:bg-accent hover:text-foreground"
                }`}
              >
                {Icon("Shield")}
                Platform
              </Link>
            ) : null}
          </nav>
          <div className="border-t border-border p-3">
            <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {user.name
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{user.name}</p>
                <p className="truncate text-xs text-muted-foreground">{role}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent"
                aria-label="Sign out"
              >
                <Lucide.LogOut className="h-4 w-4" />
              </button>
            </div>
            {personId ? (
              <Link
                href="/me"
                className="mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-foreground/80 hover:bg-accent"
              >
                {Icon("User")}
                My attendance
              </Link>
            ) : null}
          </div>
        </div>
      </aside>

      {sidebarOpen ? (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-4 py-3 backdrop-blur">
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
          >
            <Lucide.Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{org.name}</p>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}