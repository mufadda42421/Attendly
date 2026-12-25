"use client";

import { useState } from "react";
const REPORT_TYPES = [
  { value: "daily", label: "Daily attendance" },
  { value: "weekly", label: "Weekly attendance" },
  { value: "monthly", label: "Monthly attendance" },
  { value: "individual", label: "Individual attendance" },
  { value: "group", label: "Group attendance" },
  { value: "subject", label: "Period / session attendance" },
  { value: "late", label: "Late arrivals" },
  { value: "absence", label: "Absence report" },
  { value: "hours", label: "Working hours" },
  { value: "overtime", label: "Overtime" },
  { value: "leave", label: "Leave report" },
];
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { localDateKey } from "@/lib/utils";
import { addDays } from "@/lib/utils";

export default function ReportsPage() {
  const today = localDateKey();
  const [type, setType] = useState("daily");
  const [from, setFrom] = useState(localDateKey(addDays(new Date(), -29)));
  const [to, setTo] = useState(today);
  const [format, setFormat] = useState<"csv" | "xlsx">("csv");

  function download() {
    const url = `/api/reports/export?type=${type}&from=${from}&to=${to}&format=${format}`;
    window.open(url, "_blank");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">Generate and export attendance reports.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Generate report</CardTitle>
          <CardDescription>Choose a report type and date range, then download.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Report type</Label>
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              {REPORT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>From</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label>To</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Format</Label>
            <Select value={format} onChange={(e) => setFormat(e.target.value as any)}>
              <option value="csv">CSV</option>
              <option value="xlsx">Excel (XLSX)</option>
            </Select>
          </div>
          <Button onClick={download}>Download report</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Available reports</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2">
            {REPORT_TYPES.map((t) => (
              <div key={t.value} className="rounded-xl border border-border p-3 text-sm">
                <p className="font-medium">{t.label}</p>
                
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}