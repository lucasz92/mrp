"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CirclePlus, MapPin, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

type Option = { id: string; code: string; name: string };
type LocationRecord = {
  id: string;
  warehouse_id: string;
  parent_id: string | null;
  code: string;
  name: string;
  sector: string | null;
  panol: string | null;
  row_code: string | null;
  column_code: string | null;
  level_code: string | null;
  position_code: string | null;
  location_type: string;
  max_capacity: number | null;
  capacity_unit: string | null;
  allow_mixed_materials: boolean;
  restricted_category_id: string | null;
  barcode: string | null;
  qr_code: string | null;
  notes: string | null;
  active: boolean;
  warehouse_name: string;
  parent_name: string | null;
  category_name: string | null;
};

type LocationForm = Omit<
  LocationRecord,
  "id" | "warehouse_name" | "parent_name" | "category_name"
>;

const EMPTY_FORM: LocationForm = {
  warehouse_id: "",
  parent_id: null,
  code: "",
  name: "",
  sector: "",
  panol: "",
  row_code: "",
  column_code: "",
  level_code: "",
  position_code: "",
  location_type: "almacenamiento",
  max_capacity: null,
  capacity_unit: "",
  allow_mixed_materials: true,
  restricted_category_id: null,
  barcode: "",
  qr_code: "",
  notes: "",
  active: true,
};

const LOCATION_TYPES = [
  ["almacenamiento", "Almacenamiento"],
  ["recepcion", "Recepción"],
  ["cuarentena", "Cuarentena"],
  ["rechazo", "Rechazo"],
  ["despacho", "Despacho"],
  ["transito", "Tránsito"],
] as const;

export function LocationsWorkspace({
  initialRows,
  warehouses,
  categories,
  canWrite,
}: {
  initialRows: LocationRecord[];
  warehouses: Option[];
  categories: Option[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initialRows);
  const [query, setQuery] = React.useState("");
  const [editing, setEditing] = React.useState<LocationRecord | null>(null);
  const [form, setForm] = React.useState<LocationForm>({ ...EMPTY_FORM });
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<{ tone: "success" | "error"; text: string } | null>(null);

  React.useEffect(() => setRows(initialRows), [initialRows]);

  const filteredRows = React.useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      [row.code, row.name, row.warehouse_name, row.sector, row.panol, row.location_type, row.parent_name]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [rows, query]);

  const openNew = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, warehouse_id: warehouses[0]?.id ?? "" });
    setNotice(null);
    setDialogOpen(true);
  };

  const openEdit = (row: LocationRecord) => {
    setEditing(row);
    setForm({
      warehouse_id: row.warehouse_id,
      parent_id: row.parent_id,
      code: row.code,
      name: row.name,
      sector: row.sector,
      panol: row.panol,
      row_code: row.row_code,
      column_code: row.column_code,
      level_code: row.level_code,
      position_code: row.position_code,
      location_type: row.location_type,
      max_capacity: row.max_capacity,
      capacity_unit: row.capacity_unit,
      allow_mixed_materials: row.allow_mixed_materials,
      restricted_category_id: row.restricted_category_id,
      barcode: row.barcode,
      qr_code: row.qr_code,
      notes: row.notes,
      active: row.active,
    });
    setNotice(null);
    setDialogOpen(true);
  };

  const setField = <K extends keyof LocationForm>(key: K, value: LocationForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    if (!form.code.trim() || !form.name.trim() || !form.warehouse_id) {
      setNotice({ tone: "error", text: "Código, nombre y depósito son obligatorios." });
      return;
    }
    if (form.parent_id && form.parent_id === editing?.id) {
      setNotice({ tone: "error", text: "Una ubicación no puede ser su propia ubicación superior." });
      return;
    }
    if (form.max_capacity !== null && (!Number.isFinite(form.max_capacity) || form.max_capacity < 0)) {
      setNotice({ tone: "error", text: "La capacidad debe ser cero o mayor." });
      return;
    }

    const payload = {
      ...form,
      code: form.code.trim(),
      name: form.name.trim(),
      sector: form.sector?.trim() || null,
      panol: form.panol?.trim() || null,
      row_code: form.row_code?.trim() || null,
      column_code: form.column_code?.trim() || null,
      level_code: form.level_code?.trim() || null,
      position_code: form.position_code?.trim() || null,
      capacity_unit: form.capacity_unit?.trim() || null,
      barcode: form.barcode?.trim() || null,
      qr_code: form.qr_code?.trim() || null,
      notes: form.notes?.trim() || null,
      max_capacity: form.max_capacity === null ? null : Number(form.max_capacity),
    };

    setSaving(true);
    try {
      const supabase = createClient();
      const result = editing
        ? await supabase.from("locations").update(payload).eq("id", editing.id)
        : await supabase.from("locations").insert(payload);
      if (result.error) throw result.error;
      setDialogOpen(false);
      setNotice({ tone: "success", text: `Ubicación ${editing ? "actualizada" : "creada"}.` });
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "No se pudo guardar la ubicación." });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: LocationRecord) => {
    setNotice(null);
    try {
      const { error } = await createClient().from("locations").update({ active: !row.active }).eq("id", row.id);
      if (error) throw error;
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, active: !item.active } : item));
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "No se pudo cambiar el estado." });
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-strong">Organización del depósito</p>
          <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground lg:text-3xl">Ubicaciones físicas</h1>
          <p className="mt-1 text-sm text-muted-foreground">Administrá sectores, posiciones, capacidades y restricciones de almacenamiento.</p>
        </div>
        {canWrite && <Button onClick={openNew} disabled={warehouses.length === 0}><CirclePlus className="h-4 w-4" /> Nueva ubicación</Button>}
      </header>

      {notice && !dialogOpen && <div role={notice.tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${notice.tone === "error" ? "border-[#f1c5c2] bg-white text-[#923b36]" : "border-[#b8d9bd] bg-brand-soft text-[#205b31]"}`}>{notice.text}</div>}

      {warehouses.length === 0 && <div className="rounded-lg border border-[#e7dba8] bg-[#fffbeb] px-4 py-3 text-sm text-[#785b08]">Primero creá un depósito para poder agregar ubicaciones.</div>}

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <CardTitle className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[#16875b]" /> Ubicaciones</CardTitle>
          <span className="text-xs text-muted-foreground">{filteredRows.length} de {rows.length}</span>
        </CardHeader>
        <div className="border-b border-border px-5 py-3">
          <div className="relative max-w-lg"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar código, sector o depósito..." className="pl-9" /></div>
        </div>
        {filteredRows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-[#f8f9fa] text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3">Código / nombre</th><th className="px-5 py-3">Depósito y superior</th><th className="px-5 py-3">Sector / pañol</th><th className="px-5 py-3">Tipo</th><th className="px-5 py-3">Capacidad</th><th className="px-5 py-3">Estado</th>{canWrite && <th className="px-5 py-3 text-right">Acciones</th>}</tr></thead>
              <tbody className="divide-y divide-border">{filteredRows.map((row) => <tr key={row.id} className="transition-colors hover:bg-[#f9fbfa]"><td className="px-5 py-3"><div className="font-mono text-xs font-semibold">{row.code}</div><div className="mt-0.5 text-xs text-muted-foreground">{row.name}</div></td><td className="px-5 py-3"><div className="text-xs">{row.warehouse_name}</div><div className="mt-0.5 text-xs text-muted-foreground">Superior: {row.parent_name ?? "—"}</div></td><td className="px-5 py-3 text-xs">{[row.sector, row.panol].filter(Boolean).join(" · ") || "—"}</td><td className="px-5 py-3 text-xs">{LOCATION_TYPES.find(([value]) => value === row.location_type)?.[1] ?? row.location_type}</td><td className="px-5 py-3 text-xs">{row.max_capacity === null ? "Sin límite" : `${row.max_capacity} ${row.capacity_unit ?? ""}`}</td><td className="px-5 py-3"><Badge variant={row.active ? "ok" : "default"}>{row.active ? "Activa" : "Inactiva"}</Badge></td>{canWrite && <td className="px-5 py-3 text-right"><div className="inline-flex gap-2"><Button variant="outline" size="sm" onClick={() => openEdit(row)}>Editar</Button><Button variant="ghost" size="sm" onClick={() => toggleActive(row)}>{row.active ? "Desactivar" : "Activar"}</Button></div></td>}</tr>)}</tbody>
            </table>
          </div>
        ) : <CardContent className="py-14 text-center"><MapPin className="mx-auto h-8 w-8 text-[#aab2ad]" /><p className="mt-3 text-sm font-medium">{rows.length ? "No hay resultados para esa búsqueda." : "Todavía no hay ubicaciones."}</p><p className="mt-1 text-xs text-muted-foreground">Las posiciones de stock se asignan desde los movimientos de inventario.</p></CardContent>}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto p-0">
          <div className="border-b border-border px-6 py-5 pr-14"><DialogTitle>{editing ? "Editar ubicación" : "Nueva ubicación"}</DialogTitle><p className="mt-1 text-xs text-muted-foreground">La ubicación se conserva en el historial aunque luego se desactive.</p></div>
          <form onSubmit={save} className="space-y-4 px-6 py-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="loc-code">Código *</Label><Input id="loc-code" required value={form.code} onChange={(event) => setField("code", event.target.value)} placeholder="DEP1-A-01" maxLength={80} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-name">Nombre *</Label><Input id="loc-name" required value={form.name} onChange={(event) => setField("name", event.target.value)} placeholder="Estantería A · Nivel 1" maxLength={160} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-warehouse">Depósito *</Label><select id="loc-warehouse" required value={form.warehouse_id} onChange={(event) => setField("warehouse_id", event.target.value)} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="">Seleccionar depósito</option>{warehouses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="loc-parent">Ubicación superior</Label><select id="loc-parent" value={form.parent_id ?? ""} onChange={(event) => setField("parent_id", event.target.value || null)} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="">Sin ubicación superior</option>{rows.filter((item) => item.id !== editing?.id && item.warehouse_id === form.warehouse_id && item.active).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="loc-sector">Sector</Label><Input id="loc-sector" value={form.sector ?? ""} onChange={(event) => setField("sector", event.target.value)} maxLength={80} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-panol">Pañol</Label><Input id="loc-panol" value={form.panol ?? ""} onChange={(event) => setField("panol", event.target.value)} maxLength={80} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-row">Fila</Label><Input id="loc-row" value={form.row_code ?? ""} onChange={(event) => setField("row_code", event.target.value)} maxLength={40} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-column">Columna</Label><Input id="loc-column" value={form.column_code ?? ""} onChange={(event) => setField("column_code", event.target.value)} maxLength={40} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-level">Nivel</Label><Input id="loc-level" value={form.level_code ?? ""} onChange={(event) => setField("level_code", event.target.value)} maxLength={40} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-position">Posición</Label><Input id="loc-position" value={form.position_code ?? ""} onChange={(event) => setField("position_code", event.target.value)} maxLength={40} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-type">Tipo</Label><select id="loc-type" value={form.location_type} onChange={(event) => setField("location_type", event.target.value)} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm">{LOCATION_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="loc-capacity">Capacidad máxima</Label><Input id="loc-capacity" type="number" min="0" step="0.0001" value={form.max_capacity ?? ""} onChange={(event) => setField("max_capacity", event.target.value === "" ? null : Number(event.target.value))} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-capacity-unit">Unidad de capacidad</Label><Input id="loc-capacity-unit" value={form.capacity_unit ?? ""} onChange={(event) => setField("capacity_unit", event.target.value)} placeholder="kg, m³, unidades" maxLength={20} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-category">Categoría restringida</Label><select id="loc-category" value={form.restricted_category_id ?? ""} onChange={(event) => setField("restricted_category_id", event.target.value || null)} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="">Sin restricción</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="loc-barcode">Código de barras</Label><Input id="loc-barcode" value={form.barcode ?? ""} onChange={(event) => setField("barcode", event.target.value)} maxLength={120} /></div>
              <div className="space-y-1.5"><Label htmlFor="loc-qr">Código QR</Label><Input id="loc-qr" value={form.qr_code ?? ""} onChange={(event) => setField("qr_code", event.target.value)} maxLength={120} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="loc-notes">Notas</Label><textarea id="loc-notes" value={form.notes ?? ""} onChange={(event) => setField("notes", event.target.value)} rows={3} maxLength={1000} className="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus:border-brand-strong focus:ring-3 focus:ring-brand/15" /></div>
              <label className="flex items-center gap-2 rounded-lg border border-border bg-[#fafbfb] px-3 py-2.5 text-sm"><input type="checkbox" checked={form.allow_mixed_materials} onChange={(event) => setField("allow_mixed_materials", event.target.checked)} className="h-4 w-4 accent-[#16875b]" />Admite materiales mixtos</label>
              <label className="flex items-center gap-2 rounded-lg border border-border bg-[#fafbfb] px-3 py-2.5 text-sm"><input type="checkbox" checked={form.active} onChange={(event) => setField("active", event.target.checked)} className="h-4 w-4 accent-[#16875b]" />Ubicación activa</label>
            </div>
            {notice && <div role="alert" className="rounded-lg border border-[#f1c5c2] bg-[#fff7f6] px-3 py-2 text-xs text-[#923b36]">{notice.text}</div>}
            <div className="flex justify-end gap-2 border-t border-border pt-4"><Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancelar</Button><Button type="submit" disabled={saving || !canWrite}>{saving ? "Guardando…" : editing ? "Guardar cambios" : "Crear ubicación"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
