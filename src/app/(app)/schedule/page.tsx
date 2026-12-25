"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "@/components/ui/dialog";

export default function SchedulePage() {
  const toast = useToast();
  const [shifts, setShifts] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [shiftForm, setShiftForm] = useState({ name: "", startTime: "09:00", endTime: "17:30", breakMinutes: 30, graceMinutes: 10, workDays: [1, 2, 3, 4, 5], color: "#16a34a" });
  const [holidayForm, setHolidayForm] = useState({ name: "", date: "", recurring: false, description: "" });
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const [s, h] = await Promise.all([api<{ shifts: any[] }>("/api/shifts"), api<{ holidays: any[] }>("/api/holidays")]);
      setShifts(s.shifts || []);
      setHolidays(h.holidays || []);
    } catch (err) {
      toast.error("Could not load schedule", errorMessage(err));
    }
  }

  useEffect(() => { load(); }, []);

  async function createShift() {
    setSaving(true);
    try {
      await api("/api/shifts", { method: "POST", body: shiftForm });
      toast.success("Shift created");
      setShiftOpen(false);
      load();
    } catch (err) {
      toast.error("Could not create shift", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function createHoliday() {
    setSaving(true);
    try {
      await api("/api/holidays", { method: "POST", body: holidayForm });
      toast.success("Holiday added");
      setHolidayOpen(false);
      load();
    } catch (err) {
      toast.error("Could not add holiday", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function removeShift(id: string) {
    if (!confirm("Delete this shift?")) return;
    try {
      await api(`/api/shifts/${id}`, { method: "DELETE" });
      toast.success("Shift deleted");
      load();
    } catch (err) {
      toast.error("Could not delete", errorMessage(err));
    }
  }

  async function removeHoliday(id: string) {
    if (!confirm("Delete this holiday?")) return;
    try {
      await api(`/api/holidays/${id}`, { method: "DELETE" });
      toast.success("Holiday deleted");
      load();
    } catch (err) {
      toast.error("Could not delete", errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Schedule</h1>
        <p className="text-sm text-muted-foreground">Shifts and holidays.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Shifts</CardTitle>
              <CardDescription>{shifts.length} shifts</CardDescription>
            </div>
            <Button size="sm" onClick={() => setShiftOpen(true)}>Add shift</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {shifts.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
                  <div>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.startTime} – {s.endTime} · break {s.breakMinutes}m</p>
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => removeShift(s.id)}>Delete</Button>
              </div>
            ))}
            {shifts.length === 0 ? <p className="text-sm text-muted-foreground">No shifts.</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Holidays</CardTitle>
              <CardDescription>{holidays.length} holidays</CardDescription>
            </div>
            <Button size="sm" onClick={() => setHolidayOpen(true)}>Add holiday</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {holidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
                <div>
                  <p className="font-medium">{h.name}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(h.date)} {h.recurring ? "· recurring" : ""}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => removeHoliday(h.id)}>Delete</Button>
              </div>
            ))}
            {holidays.length === 0 ? <p className="text-sm text-muted-foreground">No holidays.</p> : null}
          </CardContent>
        </Card>
      </div>

      <Dialog open={shiftOpen} onOpenChange={setShiftOpen}>
        <DialogHeader title="Add shift" />
        <DialogBody>
          <div><Label>Name</Label><Input value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Start</Label><Input value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} placeholder="09:00" /></div>
            <div><Label>End</Label><Input value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} placeholder="17:30" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Break (min)</Label><Input type="number" value={shiftForm.breakMinutes} onChange={(e) => setShiftForm({ ...shiftForm, breakMinutes: Number(e.target.value) })} /></div>
            <div><Label>Grace (min)</Label><Input type="number" value={shiftForm.graceMinutes} onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: Number(e.target.value) })} /></div>
          </div>
          <div><Label>Color</Label><Input value={shiftForm.color} onChange={(e) => setShiftForm({ ...shiftForm, color: e.target.value })} /></div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShiftOpen(false)}>Cancel</Button>
          <Button onClick={createShift} loading={saving}>Create</Button>
        </DialogFooter>
      </Dialog>

      <Dialog open={holidayOpen} onOpenChange={setHolidayOpen}>
        <DialogHeader title="Add holiday" />
        <DialogBody>
          <div><Label>Name</Label><Input value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} /></div>
          <div><Label>Date</Label><Input type="date" value={holidayForm.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={holidayForm.recurring} onChange={(e) => setHolidayForm({ ...holidayForm, recurring: e.target.checked })} className="h-4 w-4 accent-[hsl(var(--primary))]" />
            Recurring
          </label>
          <div><Label>Description</Label><Input value={holidayForm.description} onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })} /></div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setHolidayOpen(false)}>Cancel</Button>
          <Button onClick={createHoliday} loading={saving}>Add</Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}