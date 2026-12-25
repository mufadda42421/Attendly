"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import Link from "next/link";

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api("/api/dashboard").then(setData).catch(() => {});
  }, []);

  const stats = data
    ? [
        { label: "Total people", value: data.totalPeople, href: "/people" },
        { label: "Marked today", value: data.markedToday, href: "/attendance" },
        { label: "Present today", value: data.presentToday, href: "/attendance" },
        { label: "Absent today", value: data.absentToday, href: "/attendance" },
        { label: "Late today", value: data.lateToday, href: "/attendance" },
        { label: "On leave today", value: data.onLeaveToday, href: "/leave" },
        { label: "Unmarked", value: data.unmarkedToday, href: "/attendance" },
        { label: "Pending leave", value: data.pendingLeave, href: "/leave" },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Today: {data?.today ?? "—"}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/attendance" className={cn(buttonVariants({ variant: "outline" }))}>Mark attendance</Link>
          <Link href="/reports" className={cn(buttonVariants())}>Reports</Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-2">
              <CardDescription>{s.label}</CardDescription>
              <CardTitle className="text-3xl">{s.value ?? "—"}</CardTitle>
            </CardHeader>
            <CardContent>
              <Link href={s.href} className="text-xs font-medium text-primary hover:underline">View →</Link>
            </CardContent>
          </Card>
        ))}
      </div>

      {data?.lowAttendance?.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Low attendance (last 30 days)</CardTitle>
            <CardDescription>People below the {data ? "" : ""}threshold.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.lowAttendance.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
                  <div>
                    <p className="font-medium">{p.fullName}</p>
                    <p className="text-xs text-muted-foreground">{p.code}</p>
                  </div>
                  <span className="text-sm font-semibold text-rose-600">{p.rate}%</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Quick actions</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Link href="/attendance" className={cn(buttonVariants({ variant: "secondary" }))}>Open attendance register</Link>
          <Link href="/people" className={cn(buttonVariants({ variant: "secondary" }))}>Manage people</Link>
          <Link href="/leave" className={cn(buttonVariants({ variant: "secondary" }))}>Leave requests</Link>
          <Link href="/schedule" className={cn(buttonVariants({ variant: "secondary" }))}>Schedule</Link>
          <Link href="/settings" className={cn(buttonVariants({ variant: "secondary" }))}>Settings</Link>
        </CardContent>
      </Card>
    </div>
  );
}