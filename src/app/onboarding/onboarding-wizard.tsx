"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ORG_PRESETS, ORG_TYPES } from "@/lib/org-presets";
import type { OrgType } from "@prisma/client";
import { OrgIcon } from "@/components/org-icon";
import { api, errorMessage } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export function OnboardingWizard() {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [type, setType] = useState<OrgType>("OFFICE");
  const [name, setName] = useState("");
  const [sampleData, setSampleData] = useState(true);
  const [loading, setLoading] = useState(false);

  const preset = ORG_PRESETS[type];

  async function create() {
    if (!name.trim()) {
      toast.error("Enter an organization name");
      return;
    }
    setLoading(true);
    try {
      await api("/api/orgs", {
        method: "POST",
        body: { name: name.trim(), type, sampleData },
      });
      toast.success("Organization created");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      toast.error("Could not create organization", errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Set up your organization</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose the type that best fits you. We will configure terminology, groups and features automatically.
        </p>
      </div>

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>1. Choose organization type</CardTitle>
            <CardDescription>Pick the closest match. You can change settings later.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ORG_TYPES.map((t) => {
                const p = ORG_PRESETS[t];
                const active = t === type;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                      active
                        ? "border-primary bg-primary/5 shadow-sm"
                        : "border-border bg-card hover:border-primary/40 hover:bg-accent/40"
                    }`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <OrgIcon name={p.icon} className="h-5 w-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{p.label}</span>
                      <span className="block text-xs text-muted-foreground">{p.tagline}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-6 flex justify-end">
              <Button onClick={() => setStep(2)}>Continue</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>2. Name your organization</CardTitle>
            <CardDescription>
              {preset.terminology.people}, {preset.terminology.groups.toLowerCase()} and features will be configured for a{" "}
              {preset.label.toLowerCase()}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="orgname">Organization name</Label>
              <Input id="orgname" value={name} onChange={(e) => setName(e.target.value)} placeholder={preset.label} autoFocus />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sampleData}
                onChange={(e) => setSampleData(e.target.checked)}
                className="h-4 w-4 accent-[hsl(var(--primary))]"
              />
              Add sample people and attendance data
            </label>
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
              <p className="font-medium">What you get</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                <li>{preset.defaultGroups.length} default {preset.terminology.groups.toLowerCase()}</li>
                <li>{preset.defaultLeaveTypes.length} leave types</li>
                <li>{preset.defaultShifts.length} shifts</li>
                <li>{Object.keys(preset.features).length} features enabled</li>
              </ul>
            </div>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button onClick={create} loading={loading}>
                Create organization
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}