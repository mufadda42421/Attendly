"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { getBrowserLocation } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function QrCheckinPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const toast = useToast();
  const [personCode, setPersonCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const loc = await getBrowserLocation();
      const res = await api<any>("/api/checkin/qr", {
        method: "POST",
        body: { token, personCode, lat: loc?.lat ?? null, lng: loc?.lng ?? null },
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
          <CardTitle>QR check-in</CardTitle>
          <CardDescription>Enter your ID to check in to this session.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label>Your ID</Label>
              <Input value={personCode} onChange={(e) => setPersonCode(e.target.value)} required autoFocus />
            </div>
            <Button type="submit" className="w-full" loading={loading}>Check in</Button>
          </form>
          {result ? (
            <div className="mt-4 rounded-xl border border-border bg-emerald-500/5 p-3 text-sm">
              <p className="font-medium">{result.personName}</p>
              <p className="text-xs text-muted-foreground">Status: {result.status} · {result.sessionName}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}