"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "@/components/ui/dialog";

export default function PeoplePage() {
  const toast = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<any>({ fullName: "", code: "", email: "", phone: "", designation: "", groupIds: [] as string[] });
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const params = new URLSearchParams({ pageSize: "100" });
      if (q) params.set("q", q);
      const res = await api<{ items: any[]; total: number }>(`/api/people?${params}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      toast.error("Could not load people", errorMessage(err));
    }
  }

  useEffect(() => {
    load();
    api<{ groups: any[] }>("/api/groups").then((r) => setGroups(r.groups || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [q]);

  async function createPerson() {
    setSaving(true);
    try {
      await api("/api/people", { method: "POST", body: form });
      toast.success("Person created");
      setOpen(false);
      setForm({ fullName: "", code: "", email: "", phone: "", designation: "", groupIds: [] });
      load();
    } catch (err) {
      toast.error("Could not create person", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this person?")) return;
    try {
      await api(`/api/people/${id}`, { method: "DELETE" });
      toast.success("Person deleted");
      load();
    } catch (err) {
      toast.error("Could not delete", errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">People</h1>
          <p className="text-sm text-muted-foreground">{total} total</p>
        </div>
        <div className="flex gap-2">
          <a href="/api/people/export" className={cn(buttonVariants({ variant: "outline" }))}>Export CSV</a>
          <Button onClick={() => setOpen(true)}>Add person</Button>
        </div>
      </div>

      <Card>
        <CardContent className="pt-5">
          <Input placeholder="Search by name, ID, email..." value={q} onChange={(e) => setQ(e.target.value)} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Name</th>
                  <th className="px-4 py-2.5 text-left font-semibold">ID</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Designation</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Groups</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5 font-medium">{p.fullName}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{p.code}</td>
                    <td className="px-4 py-2.5">{p.designation || "—"}</td>
                    <td className="px-4 py-2.5 text-xs">{(p.groups || []).map((g: any) => g.name).join(", ") || "—"}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.status === "ACTIVE" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant="ghost" onClick={() => remove(p.id)}>Delete</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader title="Add person" description="Create a new person profile." />
        <DialogBody>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Full name</Label>
              <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </div>
            <div>
              <Label>ID (optional)</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <Label>Designation</Label>
              <Input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            </div>
            <div>
              <Label>PIN (optional)</Label>
              <Input value={form.pin || ""} onChange={(e) => setForm({ ...form, pin: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Groups</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {groups.map((g) => {
                const selected = (form.groupIds || []).includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setForm((f: any) => ({
                        ...f,
                        groupIds: selected ? f.groupIds.filter((x: string) => x !== g.id) : [...(f.groupIds || []), g.id],
                      }))
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"
                    }`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={createPerson} loading={saving}>Create</Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}