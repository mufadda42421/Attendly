"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { getBrowserLocation } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function MePage() {
  const toast = useToast();
  const [state, setState] = useState<any>(null);
  const [pin, setPin] = useState("");
  const [wfh, setWfh] = useState(false);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const res = await api<{ state: any }>("/api/attendance/self");
      setState(res.state);
    } catch (err) {
      toast.error("Could not load", errorMessage(err));
    }
  }

  useEffect(() => { refresh(); }, []);

  async function action(act: "in" | "out" | "break_start" | "break_end") {
    setBusy(true);
    try {
      const loc = await getBrowserLocation();
      await api("/api/attendance/self", {
        method: "POST",
        body: { action: act, wfh, lat: loc?.lat ?? null, lng: loc?.lng ?? null },
      });
      toast.success("Done");
      refresh();
    } catch (err) {
      toast.error("Action failed", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function savePin() {
    setBusy(true);
    try {
      await api("/api/me/pin", { method: "PATCH", body: { pin } });
      toast.success(pin ? "PIN saved" : "PIN cleared");
      setPin("");
      refresh();
    } catch (err) {
      toast.error("Could not save PIN", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">My attendance</h1>
        <p className="text-sm text-muted-foreground">Check in, check out and manage your PIN.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Today</CardTitle>
          <CardDescription>{state?.date ?? "—"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Status</p>
              <p className="font-semibold">{state?.status ?? "—"}</p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Check-in</p>
              <p className="font-semibold">{state?.checkInAt ? new Date(state.checkInAt).toLocaleTimeString() : "—"}</p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Check-out</p>
              <p className="font-semibold">{state?.checkOutAt ? new Date(state.checkOutAt).toLocaleTimeString() : "—"}</p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted-foreground">Worked</p>
              <p className="font-semibold">{state?.workedMinutes != null ? `${Math.round(state.workedMinutes / 60 * 10) / 10}h` : "—"}</p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={wfh} onChange={(e) => setWfh(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
            Work from home
          </label>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => action("in")} loading={busy} disabled={!!state?.checkInAt}>Check in</Button>
            <Button onClick={() => action("out")} loading={busy} disabled={!state?.checkInAt || !!state?.checkOutAt} variant="secondary">Check out</Button>
            <Button onClick={() => action("break_start")} loading={busy} variant="outline">Break start</Button>
            <Button onClick={() => action("break_end")} loading={busy} variant="outline">Break end</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Attendance PIN</CardTitle>
          <CardDescription>Set or clear your PIN for PIN-based check-in.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>PIN (4-8 digits, empty to clear)</Label>
            <Input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="••••" />
          </div>
          <Button onClick={savePin} loading={busy}>Save PIN</Button>
        </CardContent>
      </Card>
    </div>
  );
}