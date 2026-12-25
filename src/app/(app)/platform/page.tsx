"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function PlatformPage() {
  const toast = useToast();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api("/api/platform").then(setData).catch((e) => toast.error("Could not load platform", errorMessage(e)));
  }, []);

  if (!data) return <p className="text-sm text-muted-foreground">Loading...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Platform admin</h1>
        <p className="text-sm text-muted-foreground">Organizations, plans and platform settings.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardDescription>Organizations</CardDescription><CardTitle className="text-3xl">{data.totals.orgs}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Active</CardDescription><CardTitle className="text-3xl">{data.totals.activeOrgs}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Users</CardDescription><CardTitle className="text-3xl">{data.totals.users}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>People</CardDescription><CardTitle className="text-3xl">{data.totals.people}</CardTitle></CardHeader></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Organizations</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Name</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Type</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Plan</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-left font-semibold">People</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.orgs.map((o: any) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-medium">{o.name}</td>
                    <td className="px-4 py-2.5 text-xs">{o.type}</td>
                    <td className="px-4 py-2.5 text-xs">{o.planName}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs ${o.status === "ACTIVE" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>{o.status}</span>
                    </td>
                    <td className="px-4 py-2.5">{o.people}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Plans</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.plans.map((p: any) => (
              <div key={p.id} className="rounded-xl border border-border p-3 text-sm">
                <p className="font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.description}</p>
                <p className="mt-1 text-xs">Monthly: {p.priceMonthly} · Yearly: {p.priceYearly}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}