"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { getBrowserLocation } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function PinCheckinPage() {
  const toast = useToast();
  const [orgSlug, setOrgSlug] = useState("");
  const [personCode, setPersonCode] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const loc = await getBrowserLocation();
      const res = await api<any>("/api/checkin/pin", {
        method: "POST",
        body: { orgSlug, personCode, pin, lat: loc?.lat ?? null, lng: loc?.lng ?? null },
      });
      setResult(res);
      toast.success("Checked in", res.status);
    } catch (err) {
      toast.error("Check-in failed", errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-10">
      <Card>
        <CardHeader>
          <CardTitle>PIN check-in</CardTitle>
          <CardDescription>Enter your organization code, ID and PIN.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label>Organization code (slug)</Label>
              <Input value={orgSlug} onChange={(e) => setOrgSlug(e.target.value)} required />
            </div>
            <div>
              <Label>Your ID</Label>
              <Input value={personCode} onChange={(e) => setPersonCode(e.target.value)} required />
            </div>
            <div>
              <Label>PIN</Label>
              <Input type="password" value={pin} onChange={(e) => setPin(e.target.value)} required />
            </div>
            <Button type="submit" className="w-full" loading={loading}>Check in</Button>
          </form>
          {result ? (
            <div className="mt-4 rounded-xl border border-border bg-emerald-500/5 p-3 text-sm">
              <p className="font-medium">{result.personName}</p>
              <p className="text-xs text-muted-foreground">Status: {result.status} · {result.checkInAt ? new Date(result.checkInAt).toLocaleTimeString() : ""}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}