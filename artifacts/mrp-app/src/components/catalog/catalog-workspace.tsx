"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, CirclePlus, Search, Store, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

export type CatalogKind = "suppliers" | "workstations" | "warehouses" | "machines" | "categories";
type FieldKind = "text" | "email" | "tel" | "number" | "textarea" | "select";
export type CatalogRow = { id: string; [key: string]: string | number | boolean | null };
export type ParentOption = { id: string; code: string; name: string };

type CatalogField = {
  key: string;
  label: string;
  kind?: FieldKind;
  required?: boolean;
  placeholder?: string;
};

const CATALOGS: Record<
  CatalogKind,
  {
    table: string;
    singular: string;
    plural: string;
    eyebrow: string;
    description: string;
    icon: typeof Store;
    fields: CatalogField[];
    columns: { key: string; label: string }[];
    searchKeys: string[];
  }
> = {
  suppliers: {
    table: "suppliers",
    singular: "proveedor",
    plural: "Proveedores",
    eyebrow: "Abastecimiento",
    description: "Contactos, condiciones y plazos de entrega para compras.",
    icon: Store,
    fields: [
      { key: "code", label: "Código", required: true, placeholder: "PROV-001" },
      { key: "name", label: "Razón social / nombre", required: true },
      { key: "tax_id", label: "CUIT / identificación" },
      { key: "contact_name", label: "Contacto" },
      { key: "email", label: "Correo", kind: "email" },
      { key: "phone", label: "Teléfono", kind: "tel" },
      { key: "default_lead_time_days", label: "Plazo habitual (días)", kind: "number" },
      { key: "payment_terms", label: "Condiciones de pago" },
      { key: "notes", label: "Notas", kind: "textarea" },
    ],
    columns: [
      { key: "code", label: "Código" },
      { key: "name", label: "Proveedor" },
      { key: "contact_name", label: "Contacto" },
      { key: "email", label: "Correo" },
      { key: "default_lead_time_days", label: "Plazo" },
    ],
    searchKeys: ["code", "name", "tax_id", "contact_name", "email"],
  },
  workstations: {
    table: "workstations",
    singular: "puesto de trabajo",
    plural: "Puestos de trabajo",
    eyebrow: "Maestros de planta",
    description: "Sectores de consumo que pueden asociarse a estructuras y solicitudes.",
    icon: Wrench,
    fields: [
      { key: "code", label: "Código", required: true, placeholder: "PUESTO-01" },
      { key: "name", label: "Nombre", required: true },
      { key: "sector", label: "Sector" },
      { key: "description", label: "Descripción", kind: "textarea" },
    ],
    columns: [
      { key: "code", label: "Código" },
      { key: "name", label: "Puesto" },
      { key: "sector", label: "Sector" },
      { key: "description", label: "Descripción" },
    ],
    searchKeys: ["code", "name", "sector", "description"],
  },
  warehouses: {
    table: "warehouses",
    singular: "depósito",
    plural: "Depósitos",
    eyebrow: "Red de almacenamiento",
    description: "Depósitos físicos a los que pertenecen las ubicaciones de stock.",
    icon: Building2,
    fields: [
      { key: "code", label: "Código", required: true, placeholder: "DEP-01" },
      { key: "name", label: "Nombre", required: true },
      { key: "address", label: "Dirección" },
      { key: "description", label: "Descripción", kind: "textarea" },
    ],
    columns: [
      { key: "code", label: "Código" },
      { key: "name", label: "Depósito" },
      { key: "address", label: "Dirección" },
      { key: "description", label: "Descripción" },
    ],
    searchKeys: ["code", "name", "address", "description"],
  },
  machines: {
    table: "machines",
    singular: "máquina",
    plural: "Máquinas",
    eyebrow: "Ingeniería de producto",
    description: "Equipos y familias para los que se planifican órdenes de producción.",
    icon: Wrench,
    fields: [
      { key: "code", label: "Código", required: true, placeholder: "MAQ-001" },
      { key: "name", label: "Nombre", required: true },
      { key: "family", label: "Familia" },
      { key: "description", label: "Descripción", kind: "textarea" },
    ],
    columns: [
      { key: "code", label: "Código" },
      { key: "name", label: "Máquina" },
      { key: "family", label: "Familia" },
      { key: "description", label: "Descripción" },
    ],
    searchKeys: ["code", "name", "family", "description"],
  },
  categories: {
    table: "material_categories",
    singular: "categoría",
    plural: "Categorías de materiales",
    eyebrow: "Maestro de materiales",
    description: "Familias jerárquicas para clasificar materiales y restringir ubicaciones.",
    icon: Building2,
    fields: [
      { key: "code", label: "Código", required: true, placeholder: "CAT-01" },
      { key: "name", label: "Nombre", required: true },
      { key: "parent_id", label: "Categoría superior", kind: "select" },
      { key: "description", label: "Descripción", kind: "textarea" },
    ],
    columns: [
      { key: "code", label: "Código" },
      { key: "name", label: "Categoría" },
      { key: "parent_id", label: "Categoría superior" },
      { key: "description", label: "Descripción" },
    ],
    searchKeys: ["code", "name", "description"],
  },
};

function makeInitialValues(kind: CatalogKind, row?: CatalogRow) {
  const values: Record<string, string | boolean> = { active: true };
  for (const field of CATALOGS[kind].fields) {
    const value = row?.[field.key];
    values[field.key] = value === null || value === undefined ? "" : String(value);
  }
  if (row && typeof row.active === "boolean") values.active = row.active;
  if (kind === "suppliers" && !row) values.default_lead_time_days = "0";
  return values;
}

export function CatalogWorkspace({
  kind,
  initialRows,
  canWrite,
  parentOptions = [],
}: {
  kind: CatalogKind;
  initialRows: CatalogRow[];
  canWrite: boolean;
  parentOptions?: ParentOption[];
}) {
  const router = useRouter();
  const config = CATALOGS[kind];
  const Icon = config.icon;
  const [rows, setRows] = React.useState(initialRows);
  const [search, setSearch] = React.useState("");
  const [editing, setEditing] = React.useState<CatalogRow | null>(null);
  const [values, setValues] = React.useState(() => makeInitialValues(kind));
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<{ tone: "success" | "error"; text: string } | null>(null);

  React.useEffect(() => setRows(initialRows), [initialRows]);

  const filteredRows = React.useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      config.searchKeys
        .map((key) => {
          if (key === "parent_id") return parentOptions.find((option) => option.id === row[key])?.name ?? "";
          return String(row[key] ?? "");
        })
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [config.searchKeys, parentOptions, rows, search]);

  const openNew = () => {
    setEditing(null);
    setValues(makeInitialValues(kind));
    setNotice(null);
    setDialogOpen(true);
  };

  const openEdit = (row: CatalogRow) => {
    setEditing(row);
    setValues(makeInitialValues(kind, row));
    setNotice(null);
    setDialogOpen(true);
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    const payload: Record<string, string | number | boolean | null> = {
      active: Boolean(values.active),
    };
    for (const field of config.fields) {
      const raw = values[field.key];
      if (field.key === "default_lead_time_days") {
        payload[field.key] = Number(raw || 0);
      } else {
        const normalized = String(raw ?? "").trim();
        payload[field.key] = normalized || null;
      }
    }
    if (!payload.code || !payload.name) {
      setNotice({ tone: "error", text: "El código y el nombre son obligatorios." });
      return;
    }
    if (kind === "suppliers" && Number(payload.default_lead_time_days) < 0) {
      setNotice({ tone: "error", text: "El plazo de entrega no puede ser negativo." });
      return;
    }
    if (kind === "categories" && editing?.id === payload.parent_id) {
      setNotice({ tone: "error", text: "Una categoría no puede depender de sí misma." });
      return;
    }

    setSaving(true);
    try {
      // `kind` is a closed union mapped to this constant allowlist; values never choose a table name.
      const client = createClient() as unknown as {
        from: (table: string) => {
          insert: (data: Record<string, unknown>) => Promise<{ error: Error | null }>;
          update: (data: Record<string, unknown>) => {
            eq: (column: string, value: string) => Promise<{ error: Error | null }>;
          };
        };
      };
      const table = client.from(config.table);
      const result = editing
        ? await table.update(payload).eq("id", editing.id)
        : await table.insert(payload);
      if (result.error) throw result.error;
      setDialogOpen(false);
      setNotice({
        tone: "success",
        text: `${config.singular[0].toUpperCase()}${config.singular.slice(1)} ${editing ? "actualizado" : "creado"}.`,
      });
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : `No se pudo guardar el ${config.singular}.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: CatalogRow) => {
    if (!canWrite) return;
    const nextActive = !row.active;
    setNotice(null);
    try {
      // The table name still comes only from the fixed catalog allowlist above.
      const client = createClient() as unknown as {
        from: (table: string) => {
          update: (data: Record<string, unknown>) => {
            eq: (column: string, value: string) => Promise<{ error: Error | null }>;
          };
        };
      };
      const { error } = await client.from(config.table).update({ active: nextActive }).eq("id", row.id);
      if (error) throw error;
      setRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, active: nextActive } : entry));
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "No se pudo cambiar el estado." });
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-strong">{config.eyebrow}</p>
          <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground lg:text-3xl">{config.plural}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{config.description}</p>
        </div>
        {canWrite && <Button onClick={openNew}><CirclePlus className="h-4 w-4" /> Nuevo {config.singular}</Button>}
      </header>

      {notice && !dialogOpen && (
        <div role={notice.tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${notice.tone === "error" ? "border-[#f1c5c2] bg-white text-[#923b36]" : "border-[#b8d9bd] bg-brand-soft text-[#205b31]"}`}>
          {notice.text}
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <CardTitle className="flex items-center gap-2"><Icon className="h-4 w-4 text-[#16875b]" /> {config.plural}</CardTitle>
          <span className="text-xs text-muted-foreground">{filteredRows.length} de {rows.length}</span>
        </CardHeader>
        <div className="border-b border-border px-5 py-3">
          <div className="relative max-w-lg">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Buscar ${config.plural.toLocaleLowerCase()}...`} className="pl-9" />
          </div>
        </div>
        {filteredRows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-[#f8f9fa] text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <tr>{config.columns.map((column) => <th key={column.key} className="px-5 py-3">{column.label}</th>)}<th className="px-5 py-3">Estado</th>{canWrite && <th className="px-5 py-3 text-right">Acciones</th>}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-[#f9fbfa]">
                    {config.columns.map((column) => {
                      const value = column.key === "parent_id"
                        ? parentOptions.find((option) => option.id === row[column.key])?.name ?? "—"
                        : row[column.key];
                      return <td key={column.key} className="max-w-[280px] px-5 py-3 text-xs text-foreground"><span className={column.key === "code" ? "font-mono font-semibold" : ""}>{value === null || value === "" || value === undefined ? "—" : String(value)}</span></td>;
                    })}
                    <td className="px-5 py-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${row.active ? "bg-brand-soft text-[#205b31]" : "bg-secondary text-muted-foreground"}`}><span className={`h-1.5 w-1.5 rounded-full ${row.active ? "bg-brand" : "bg-[#a0a7ae]"}`} />{row.active ? "Activo" : "Inactivo"}</span></td>
                    {canWrite && <td className="px-5 py-3 text-right"><div className="inline-flex gap-2"><Button variant="outline" size="sm" onClick={() => openEdit(row)}>Editar</Button><Button variant="ghost" size="sm" onClick={() => toggleActive(row)}>{row.active ? "Desactivar" : "Activar"}</Button></div></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <CardContent className="py-14 text-center">
            <Icon className="mx-auto h-8 w-8 text-[#aab2ad]" />
            <p className="mt-3 text-sm font-medium">{rows.length ? "No hay resultados para esa búsqueda." : `Todavía no hay ${config.plural.toLocaleLowerCase()}.`}</p>
            {canWrite && rows.length === 0 && <Button variant="outline" className="mt-4" onClick={openNew}><CirclePlus className="h-4 w-4" /> Crear el primero</Button>}
          </CardContent>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto p-0">
          <div className="border-b border-border px-6 py-5 pr-14">
            <DialogTitle>{editing ? "Editar" : "Nuevo"} {config.singular}</DialogTitle>
            <p className="mt-1 text-xs text-muted-foreground">Los registros usados por otros módulos se desactivan para conservar su historial.</p>
          </div>
          <form onSubmit={save} className="space-y-4 px-6 py-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {config.fields.map((field) => (
                <div key={field.key} className={`space-y-1.5 ${field.kind === "textarea" || field.key === "name" ? "sm:col-span-2" : ""}`}>
                  <Label htmlFor={`catalog-${field.key}`}>{field.label}{field.required ? " *" : ""}</Label>
                  {field.kind === "textarea" ? (
                    <textarea id={`catalog-${field.key}`} value={String(values[field.key] ?? "")} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} rows={3} maxLength={1000} className="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus:border-brand-strong focus:ring-3 focus:ring-brand/15" />
                  ) : field.kind === "select" ? (
                    <select id={`catalog-${field.key}`} value={String(values[field.key] ?? "")} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm">
                      <option value="">Sin categoría superior</option>
                      {parentOptions.filter((option) => option.id !== editing?.id).map((option) => <option key={option.id} value={option.id}>{option.code} · {option.name}</option>)}
                    </select>
                  ) : (
                    <Input id={`catalog-${field.key}`} type={field.kind ?? "text"} required={field.required} min={field.kind === "number" ? 0 : undefined} step={field.kind === "number" ? 1 : undefined} value={String(values[field.key] ?? "")} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} placeholder={field.placeholder} maxLength={field.kind === "number" ? undefined : 200} />
                  )}
                </div>
              ))}
              <label className="flex items-center gap-2 rounded-lg border border-border bg-[#fafbfb] px-3 py-2.5 text-sm sm:col-span-2">
                <input type="checkbox" checked={Boolean(values.active)} onChange={(event) => setValues((current) => ({ ...current, active: event.target.checked }))} className="h-4 w-4 accent-[#16875b]" />
                Registro activo
              </label>
            </div>
            {notice && <div role="alert" className="rounded-lg border border-[#f1c5c2] bg-[#fff7f6] px-3 py-2 text-xs text-[#923b36]">{notice.text}</div>}
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancelar</Button>
              <Button type="submit" disabled={saving || !canWrite}>{saving ? "Guardando…" : editing ? "Guardar cambios" : `Crear ${config.singular}`}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
