"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { toDateOnly, dateKey, localDateKey } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Tabs } from "@/components/ui/table";

const STATUSES = [
  { value: "PRESENT", label: "Present", color: "bg-emerald-500" },
  { value: "ABSENT", label: "Absent", color: "bg-rose-500" },
  { value: "LATE", label: "Late", color: "bg-amber-500" },
  { value: "HALF_DAY", label: "Half day", color: "bg-sky-500" },
  { value: "ON_LEAVE", label: "Leave", color: "bg-violet-500" },
  { value: "EXCUSED", label: "Excused", color: "bg-slate-500" },
  { value: "REMOTE", label: "Remote", color: "bg-teal-500" },
];

export default function AttendancePage() {
  const toast = useToast();
  const [tab, setTab] = useState<"register" | "sessions" | "import">("register");
  const [date, setDate] = useState(localDateKey());
  const [groupId, setGroupId] = useState("");
  const [groups, setGroups] = useState<any[]>([]);
  const [people, setPeople] = useState<any[]>([]);
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionForm, setSessionForm] = useState({
    name: "Check-in session",
    kind: "EVENT",
    date: localDateKey(),
    groupId: "",
    allowQr: true,
    allowPin: true,
    allowSelf: false,
    allowLocation: false,
    qrValidityMinutes: 120,
    lateAfter: "",
  });
  const [creatingSession, setCreatingSession] = useState(false);

  useEffect(() => {
    api<{ groups: any[] }>("/api/groups").then((r) => setGroups(r.groups || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (tab !== "register") return;
    const params = new URLSearchParams({ pageSize: "200" });
    if (groupId) params.set("groupId", groupId);
    api<{ items: any[] }>(`/api/people?${params.toString()}`)
      .then((r) => {
        setPeople(r.items || []);
        const m: Record<string, string> = {};
        (r.items || []).forEach((p: any) => (m[p.id] = "PRESENT"));
        setStatusMap(m);
      })
      .catch(() => {});
  }, [tab, groupId]);

  useEffect(() => {
    if (tab === "sessions") {
      api<{ sessions: any[] }>("/api/attendance/sessions").then((r) => setSessions(r.sessions || [])).catch(() => {});
    }
  }, [tab]);

  async function saveRegister() {
    if (!people.length) return;
    setSaving(true);
    try {
      const entries = people.map((p) => ({ personId: p.id, status: statusMap[p.id] || "PRESENT" }));
      const res = await api<{ created: number; updated: number; unchanged: number }>("/api/attendance/mark", {
        method: "POST",
        body: { date, entries },
      });
      toast.success("Attendance saved", `${res.created} created, ${res.updated} updated, ${res.unchanged} unchanged.`);
    } catch (err) {
      toast.error("Could not save attendance", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function createSession() {
    setCreatingSession(true);
    try {
      const payload: any = {
        name: sessionForm.name,
        kind: sessionForm.kind,
        date: sessionForm.date,
        groupId: sessionForm.groupId || null,
        allowQr: sessionForm.allowQr,
        allowPin: sessionForm.allowPin,
        allowSelf: sessionForm.allowSelf,
        allowLocation: sessionForm.allowLocation,
        qrValidityMinutes: sessionForm.qrValidityMinutes,
        lateAfter: sessionForm.lateAfter || "",
      };
      const res = await api<{ session: any }>("/api/attendance/sessions", { method: "POST", body: payload });
      toast.success("Session created", res.session?.qrToken ? "QR code generated." : "");
      setSessionForm({ ...sessionForm, name: "Check-in session" });
      const r = await api<{ sessions: any[] }>("/api/attendance/sessions");
      setSessions(r.sessions || []);
    } catch (err) {
      toast.error("Could not create session", errorMessage(err));
    } finally {
      setCreatingSession(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Attendance</h1>
        <p className="text-sm text-muted-foreground">Mark daily registers and manage check-in sessions.</p>
      </div>

      <Tabs
        items={[
          { value: "register", label: "Daily register" },
          { value: "sessions", label: "Sessions & QR" },
          { value: "import", label: "Import" },
        ]}
        value={tab}
        onChange={(v) => setTab(v as any)}
      />

      {tab === "register" ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle>Daily register</CardTitle>
              <CardDescription>Mark attendance for {date}.</CardDescription>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <Label htmlFor="date">Date</Label>
                <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
              </div>
              <div>
                <Label htmlFor="group">Group</Label>
                <Select id="group" value={groupId} onChange={(e) => setGroupId(e.target.value)} className="w-48">
                  <option value="">All people</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </Select>
              </div>
              <Button onClick={saveRegister} loading={saving} disabled={!people.length}>
                Save attendance
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {!people.length ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No people found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 pr-3">Person</th>
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {people.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 font-medium">{p.fullName}</td>
                        <td className="py-2 pr-3 text-muted-foreground">{p.code}</td>
                        <td className="py-2">
                          <div className="flex flex-wrap gap-1">
                            {STATUSES.map((s) => {
                              const active = statusMap[p.id] === s.value;
                              return (
                                <button
                                  key={s.value}
                                  type="button"
                                  onClick={() => setStatusMap((m) => ({ ...m, [p.id]: s.value }))}
                                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
                                    active
                                      ? "bg-primary text-primary-foreground shadow-sm"
                                      : "bg-muted text-muted-foreground hover:bg-accent"
                                  }`}
                                >
                                  {s.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === "sessions" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Create session</CardTitle>
              <CardDescription>Generate a QR code and allow PIN or self check-in.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label>Name</Label>
                <Input value={sessionForm.name} onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Kind</Label>
                  <Select value={sessionForm.kind} onChange={(e) => setSessionForm({ ...sessionForm, kind: e.target.value })}>
                    <option value="DAILY">Daily</option>
                    <option value="PERIOD">Period</option>
                    <option value="EVENT">Event</option>
                    <option value="SHIFT">Shift</option>
                  </Select>
                </div>
                <div>
                  <Label>Date</Label>
                  <Input type="date" value={sessionForm.date} onChange={(e) => setSessionForm({ ...sessionForm, date: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Group (optional)</Label>
                <Select value={sessionForm.groupId} onChange={(e) => setSessionForm({ ...sessionForm, groupId: e.target.value })}>
                  <option value="">All</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sessionForm.allowQr} onChange={(e) => setSessionForm({ ...sessionForm, allowQr: e.target.checked })} /> QR</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sessionForm.allowPin} onChange={(e) => setSessionForm({ ...sessionForm, allowPin: e.target.checked })} /> PIN</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sessionForm.allowSelf} onChange={(e) => setSessionForm({ ...sessionForm, allowSelf: e.target.checked })} /> Self</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sessionForm.allowLocation} onChange={(e) => setSessionForm({ ...sessionForm, allowLocation: e.target.checked })} /> Location</label>
              </div>
              <div>
                <Label>QR validity (minutes, 0 = no expiry)</Label>
                <Input type="number" value={sessionForm.qrValidityMinutes} onChange={(e) => setSessionForm({ ...sessionForm, qrValidityMinutes: Number(e.target.value) })} />
              </div>
              <div>
                <Label>Late after (HH:mm, optional)</Label>
                <Input value={sessionForm.lateAfter} onChange={(e) => setSessionForm({ ...sessionForm, lateAfter: e.target.value })} placeholder="09:15" />
              </div>
              <Button onClick={createSession} loading={creatingSession} className="w-full">
                Create session
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent sessions</CardTitle>
              <CardDescription>Close or delete sessions.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No sessions yet.</p>
              ) : (
                sessions.map((s) => (
                  <div key={s.id} className="rounded-xl border border-border p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{s.name}</p>
                        <p className="text-xs text-muted-foreground">{s.kind} · {String(s.date).slice(0, 10)} · {s.status}</p>
                      </div>
                      <div className="flex gap-1">
                        {s.status === "OPEN" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              await api(`/api/attendance/sessions/${s.id}`, { method: "PATCH", body: { status: "CLOSED" } });
                              const r = await api<{ sessions: any[] }>("/api/attendance/sessions");
                              setSessions(r.sessions || []);
                              toast.success("Session closed");
                            }}
                          >
                            Close
                          </Button>
                        ) : null}
                        {s.kind !== "DAILY" ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={async () => {
                              await api(`/api/attendance/sessions/${s.id}`, { method: "DELETE" });
                              const r = await api<{ sessions: any[] }>("/api/attendance/sessions");
                              setSessions(r.sessions || []);
                              toast.success("Session deleted");
                            }}
                          >
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    {s.qrToken ? (
                      <p className="mt-2 break-all font-mono text-[11px] text-muted-foreground">QR token: {s.qrToken}</p>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "import" ? (
        <ImportPanel />
      ) : null}
    </div>
  );
}

function ImportPanel() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function upload() {
    if (!file) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", mode);
      const res = await api<any>("/api/attendance/import", { method: "POST", formData: fd });
      setResult(res);
      toast.success("Import complete", `${res.created} created, ${res.updated} updated, ${res.skipped} skipped.`);
    } catch (err) {
      toast.error("Import failed", errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import attendance</CardTitle>
        <CardDescription>Upload a CSV or Excel file. Download the template first.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <a href="/api/attendance/template" className="text-sm font-medium text-primary hover:underline">
          Download template CSV
        </a>
        <div>
          <label className="block text-sm font-medium">File</label>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium">Mode</label>
          <select value={mode} onChange={(e) => setMode(e.target.value as any)} className="mt-1 rounded-lg border border-input bg-card px-3 py-2 text-sm">
            <option value="skip">Skip existing</option>
            <option value="update">Update existing</option>
          </select>
        </div>
        <Button onClick={upload} loading={loading} disabled={!file}>
          Upload
        </Button>
        {result ? (
          <div className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
            <p>Created: {result.created} · Updated: {result.updated} · Skipped: {result.skipped} · Rows: {result.totalRows}</p>
            {result.errors?.length ? (
              <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">
                {result.errors.slice(0, 20).map((e: any, i: number) => (
                  <li key={i}>Row {e.row}: {e.message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}