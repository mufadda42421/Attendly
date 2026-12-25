"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "@/components/ui/dialog";

export default function LeavePage() {
  const toast = useToast();
  const [types, setTypes] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ leaveTypeId: "", startDate: "", endDate: "", halfDay: false, reason: "", personId: "" });
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"mine" | "approvals">("mine");

  async function load() {
    try {
      const [t, r] = await Promise.all([
        api<{ types: any[] }>("/api/leave/types"),
        api<{ requests: any[] }>("/api/leave/requests"),
      ]);
      setTypes(t.types || []);
      setRequests(r.requests || []);
    } catch (err) {
      toast.error("Could not load leave", errorMessage(err));
    }
  }

  useEffect(() => { load(); }, []);

  async function apply() {
    setSaving(true);
    try {
      await api("/api/leave/requests", {
        method: "POST",
        body: {
          leaveTypeId: form.leaveTypeId,
          startDate: form.startDate,
          endDate: form.endDate || form.startDate,
          halfDay: form.halfDay,
          reason: form.reason,
          ...(form.personId ? { personId: form.personId } : {}),
        },
      });
      toast.success("Leave request submitted");
      setOpen(false);
      setForm({ leaveTypeId: "", startDate: "", endDate: "", halfDay: false, reason: "", personId: "" });
      load();
    } catch (err) {
      toast.error("Could not apply", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function decide(id: string, decision: "APPROVE" | "REJECT") {
    try {
      await api(`/api/leave/requests/${id}`, { method: "PATCH", body: { decision } });
      toast.success(decision === "APPROVE" ? "Leave approved" : "Leave rejected");
      load();
    } catch (err) {
      toast.error("Could not update", errorMessage(err));
    }
  }

  const pending = requests.filter((r) => r.status === "PENDING");
  const mine = requests; // simplified

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Leave</h1>
          <p className="text-sm text-muted-foreground">{pending.length} pending requests</p>
        </div>
        <Button onClick={() => setOpen(true)}>Apply for leave</Button>
      </div>

      <div className="flex gap-2">
        <Button variant={tab === "mine" ? "default" : "outline"} onClick={() => setTab("mine")}>All requests</Button>
        <Button variant={tab === "approvals" ? "default" : "outline"} onClick={() => setTab("approvals")}>Pending approvals ({pending.length})</Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Person</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Type</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Dates</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Days</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(tab === "approvals" ? pending : mine).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium">{r.person?.fullName}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: r.leaveType?.color }} />
                        {r.leaveType?.name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs">{formatDate(r.startDate)} – {formatDate(r.endDate)}</td>
                    <td className="px-4 py-2.5">{r.days}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        r.status === "APPROVED" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" :
                        r.status === "REJECTED" ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" :
                        r.status === "PENDING" ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" :
                        "bg-muted text-muted-foreground"
                      }`}>{r.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {r.status === "PENDING" ? (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" onClick={() => decide(r.id, "APPROVE")}>Approve</Button>
                          <Button size="sm" variant="destructive" onClick={() => decide(r.id, "REJECT")}>Reject</Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader title="Apply for leave" />
        <DialogBody>
          <div>
            <Label>Leave type</Label>
            <Select value={form.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}>
              <option value="">Select type</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>{t.name} ({t.annualAllowance} days)</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start date</Label>
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <Label>End date</Label>
              <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.halfDay} onChange={(e) => setForm({ ...form, halfDay: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" />
            Half day
          </label>
          <div>
            <Label>Reason (optional)</Label>
            <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={apply} loading={saving} disabled={!form.leaveTypeId || !form.startDate}>Submit</Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}