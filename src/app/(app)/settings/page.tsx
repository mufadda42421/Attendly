"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { FEATURE_GROUPS, FEATURE_LABELS, type FeatureKey } from "@/lib/org-presets";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function SettingsPage() {
  const toast = useToast();
  const [org, setOrg] = useState<any>(null);
  const [name, setName] = useState("");
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [wh, setWh] = useState<any>({ start: "09:00", end: "17:30", breakMinutes: 30, graceMinutes: 10, overtimeThresholdMinutes: 510, workDays: [1, 2, 3, 4, 5] });
  const [threshold, setThreshold] = useState(75);
  const [saving, setSaving] = useState(false);
  const [members, setMembers] = useState<any[]>([]);
  const [customFields, setCustomFields] = useState<any[]>([]);

  async function load() {
    try {
      const [s, m, c] = await Promise.all([
        api<any>("/api/orgs/settings"),
        api<{ members: any[] }>("/api/orgs/members"),
        api<{ fields: any[] }>("/api/custom-fields"),
      ]);
      setOrg(s.org);
      setName(s.org.name);
      setFeatures(s.org.settings?.features || {});
      setWh(s.org.settings?.workingHours || wh);
      setThreshold(s.org.settings?.attendance?.lowAttendanceThreshold ?? 75);
      setMembers(m.members || []);
      setCustomFields(c.fields || []);
    } catch (err) {
      toast.error("Could not load settings", errorMessage(err));
    }
  }

  useEffect(() => { load(); }, []);

  async function saveGeneral() {
    setSaving(true);
    try {
      await api("/api/orgs/settings", { method: "PATCH", body: { name, settings: { workingHours: wh, attendance: { lowAttendanceThreshold: threshold } } } });
      toast.success("Settings saved");
      load();
    } catch (err) {
      toast.error("Could not save", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function saveFeatures() {
    setSaving(true);
    try {
      await api("/api/orgs/settings", { method: "PATCH", body: { settings: { features } } });
      toast.success("Features saved");
      load();
    } catch (err) {
      toast.error("Could not save features", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleFeature(key: string, val: boolean) {
    setFeatures((f) => ({ ...f, [key]: val }));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Organization configuration.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>General</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>Organization name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Work start</Label>
              <Input value={wh.start} onChange={(e) => setWh({ ...wh, start: e.target.value })} />
            </div>
            <div>
              <Label>Work end</Label>
              <Input value={wh.end} onChange={(e) => setWh({ ...wh, end: e.target.value })} />
            </div>
            <div>
              <Label>Break (min)</Label>
              <Input type="number" value={wh.breakMinutes} onChange={(e) => setWh({ ...wh, breakMinutes: Number(e.target.value) })} />
            </div>
            <div>
              <Label>Grace (min)</Label>
              <Input type="number" value={wh.graceMinutes} onChange={(e) => setWh({ ...wh, graceMinutes: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Low attendance threshold (%)</Label>
            <Input type="number" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
          </div>
          <Button onClick={saveGeneral} loading={saving}>Save general</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Features</CardTitle>
          <CardDescription>Toggle features for this organization. Plan limits still apply.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {FEATURE_GROUPS.map((g) => (
            <div key={g.label}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {g.keys.map((k) => (
                  <div key={k} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{FEATURE_LABELS[k].label}</p>
                      <p className="text-xs text-muted-foreground">{FEATURE_LABELS[k].description}</p>
                    </div>
                    <Switch
                      checked={features[k] !== false}
                      onCheckedChange={(v) => toggleFeature(k, v)}
                      disabled={k === "manual_attendance"}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <Button onClick={saveFeatures} loading={saving}>Save features</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>{members.length} members</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
                <div>
                  <p className="font-medium">{m.user?.name || m.invitedName || m.invitedEmail}</p>
                  <p className="text-xs text-muted-foreground">{m.user?.email || m.invitedEmail} · {m.role}</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs ${m.status === "ACTIVE" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>{m.status}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Custom fields</CardTitle>
          <CardDescription>{customFields.length} fields</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {customFields.map((f) => (
              <div key={f.id} className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
                <div>
                  <p className="font-medium">{f.name}</p>
                  <p className="text-xs text-muted-foreground">{f.key} · {f.type}</p>
                </div>
              </div>
            ))}
            {customFields.length === 0 ? <p className="text-sm text-muted-foreground">No custom fields yet.</p> : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}