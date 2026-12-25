"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

const DEMO_ACCOUNTS = [
  { email: "admin@northwind.test", label: "Northwind Admin" },
  { email: "principal@greenwood.test", label: "Greenwood Principal" },
  { email: "admin@citycare.test", label: "CityCare Admin" },
  { email: "ops@techconf.test", label: "TechConf Ops" },
  { email: "owner@brightstars.test", label: "BrightStars Owner" },
  { email: "admin@attendly.local", label: "Platform Admin", password: "Admin@12345" },
];

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("Demo@12345");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api<{ hasOrg: boolean; isPlatformAdmin: boolean }>("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      toast.success("Welcome back");
      if (res.isPlatformAdmin && !res.hasOrg) router.push("/platform");
      else if (res.hasOrg) router.push("/dashboard");
      else router.push("/onboarding");
    } catch (err) {
      toast.error("Sign in failed", errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function fill(acc: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(acc.email);
    setPassword(acc.password ?? "Demo@12345");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in to Attendly</CardTitle>
        <CardDescription>Use your email and password, or pick a demo account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <Button type="submit" className="w-full" loading={loading}>
            Sign in
          </Button>
        </form>
        <div className="mt-6 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Demo accounts</p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                onClick={() => fill(a)}
                className="rounded-lg border border-border bg-card px-2.5 py-2 text-left text-xs transition-colors hover:bg-accent"
              >
                <span className="block font-medium">{a.label}</span>
                <span className="block truncate text-muted-foreground">{a.email}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          No account?{" "}
          <Link href="/register" className="font-medium text-primary hover:underline">
            Create one
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}