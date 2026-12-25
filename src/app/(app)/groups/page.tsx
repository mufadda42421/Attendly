"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "@/components/ui/dialog";

export default function GroupsPage() {
  const toast = useToast();
  const [groups, setGroups] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "group", description: "", parentId: null as string | null });
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const res = await api<{ groups: any[] }>("/api/groups");
      setGroups(res.groups || []);
    } catch (err) {
      toast.error("Could not load groups", errorMessage(err));
    }
  }

  useEffect(() => { load(); }, []);

  async function create() {
    setSaving(true);
    try {
      await api("/api/groups", { method: "POST", body: form });
      toast.success("Group created");
      setOpen(false);
      setForm({ name: "", type: "group", description: "", parentId: null });
      load();
    } catch (err) {
      toast.error("Could not create group", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this group?")) return;
    try {
      await api(`/api/groups/${id}`, { method: "DELETE" });
      toast.success("Group deleted");
      load();
    } catch (err) {
      toast.error("Could not delete", errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Groups</h1>
          <p className="text-sm text-muted-foreground">{groups.length} groups</p>
        </div>
        <Button onClick={() => setOpen(true)}>Add group</Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <Card key={g.id}>
            <CardHeader>
              <CardTitle className="text-base">{g.name}</CardTitle>
              <CardDescription>{g.type} · {g._count?.members ?? 0} members</CardDescription>
            </CardHeader>
            <CardContent>
              {g.description ? <p className="text-sm text-muted-foreground">{g.description}</p> : null}
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="destructive" onClick={() => remove(g.id)}>Delete</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader title="Add group" />
        <DialogBody>
          <div>
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Type</Label>
            <Input value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} placeholder="department, class, team..." />
          </div>
          <div>
            <Label>Description</Label>
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <Label>Parent group (optional)</Label>
            <select
              value={form.parentId ?? ""}
              onChange={(e) => setForm({ ...form, parentId: e.target.value || null })}
              className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
            >
              <option value="">None</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={create} loading={saving}>Create</Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}