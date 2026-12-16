"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  CirclePlus,
  Search,
  SquarePen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

type MaterialRow = {
  id: string;
  code: string;
  description: string;
  stock_unit: string;
  category_id: string | null;
  min_stock: number;
  max_stock: number;
  lead_time_days: number;
  default_supplier_id: string | null;
  default_location_id: string | null;
  notes: string | null;
  active: boolean;
  updated_at: string;
  physical_stock: number;
  available_stock: number;
};

type MaterialOption = { id: string; code: string; name: string; parent_id?: string | null };
type MaterialFormData = Omit<
  MaterialRow,
  "id" | "updated_at" | "physical_stock" | "available_stock"
>;
type FormValues = {
  code: string;
  description: string;
  stock_unit: string;
  category_id: string;
  min_stock: string;
  max_stock: string;
  lead_time_days: string;
  default_supplier_id: string;
  default_location_id: string;
  notes: string;
  active: boolean;
};

const EMPTY_FORM: FormValues = {
  code: "",
  description: "",
  stock_unit: "UN",
  category_id: "",
  min_stock: "0",
  max_stock: "0",
  lead_time_days: "0",
  default_supplier_id: "",
  default_location_id: "",
  notes: "",
  active: true,
};

const STOCK_UNITS = [
  { group: "Unidades", values: [["UN", "Unidad"], ["PZA", "Pieza"], ["PAR", "Par"], ["JGO", "Juego"], ["SET", "Set"]] },
  { group: "Peso", values: [["KG", "Kilogramo"], ["G", "Gramo"], ["MG", "Miligramo"], ["TN", "Tonelada"]] },
  { group: "Longitud", values: [["M", "Metro"], ["CM", "Centímetro"], ["MM", "Milímetro"], ["KM", "Kilómetro"]] },
  { group: "Superficie y volumen", values: [["M2", "Metro cuadrado"], ["M3", "Metro cúbico"], ["L", "Litro"], ["ML", "Mililitro"]] },
  { group: "Presentación", values: [["CJ", "Caja"], ["PAQ", "Paquete"], ["ROL", "Rollo"], ["BUL", "Bulto"], ["BOB", "Bobina"]] },
  { group: "Tiempo", values: [["H", "Hora"], ["DIA", "Día"]] },
] as const;

function toFormValues(material?: MaterialRow): FormValues {
  if (!material) return { ...EMPTY_FORM };
  return {
    code: material.code,
    description: material.description,
    stock_unit: material.stock_unit,
    category_id: material.category_id ?? "",
    min_stock: String(material.min_stock),
    max_stock: String(material.max_stock),
    lead_time_days: String(material.lead_time_days),
    default_supplier_id: material.default_supplier_id ?? "",
    default_location_id: material.default_location_id ?? "",
    notes: material.notes ?? "",
    active: material.active,
  };
}

function toPayload(values: FormValues): MaterialFormData {
  return {
    code: values.code.trim(),
    description: values.description.trim(),
    stock_unit: values.stock_unit.trim().toUpperCase(),
    category_id: values.category_id || null,
    min_stock: Number(values.min_stock),
    max_stock: Number(values.max_stock),
    lead_time_days: Number(values.lead_time_days),
    default_supplier_id: values.default_supplier_id || null,
    default_location_id: values.default_location_id || null,
    notes: values.notes.trim() || null,
    active: values.active,
  };
}

export function MaterialsWorkspace({
  materials: initialMaterials,
  categories,
  suppliers,
  locations,
  canWrite,
  userId,
}: {
  materials: MaterialRow[];
  categories: MaterialOption[];
  suppliers: MaterialOption[];
  locations: MaterialOption[];
  canWrite: boolean;
  userId: string;
}) {
  const [materials, setMaterials] = React.useState(initialMaterials);
  const [search, setSearch] = React.useState("");
  const [stockFilter, setStockFilter] = React.useState("todos");
  const [editing, setEditing] = React.useState<MaterialRow | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [values, setValues] = React.useState<FormValues>({ ...EMPTY_FORM });
  const [categoryOptions, setCategoryOptions] = React.useState(categories);
  const [quickCategoryOpen, setQuickCategoryOpen] = React.useState(false);
  const [categoryDraft, setCategoryDraft] = React.useState({ code: "", name: "", parent_id: "" });
  const [categorySaving, setCategorySaving] = React.useState(false);
  const [categoryError, setCategoryError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  React.useEffect(() => {
    setMaterials(initialMaterials);
  }, [initialMaterials]);

  React.useEffect(() => setCategoryOptions(categories), [categories]);

  const stockUnitIsPreset = STOCK_UNITS.some((group) =>
    group.values.some(([code]) => code === values.stock_unit)
  );

  const filteredMaterials = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return materials.filter((material) => {
      const matchesSearch =
        !query ||
        material.code.toLocaleLowerCase().includes(query) ||
        material.description.toLocaleLowerCase().includes(query);
      const matchesStock =
        stockFilter === "todos" ||
        (stockFilter === "sin-stock" && material.available_stock <= 0) ||
        (stockFilter === "bajo-minimo" &&
          material.min_stock > 0 &&
          material.available_stock < material.min_stock) ||
        (stockFilter === "normal" &&
          material.available_stock > 0 &&
          (!material.min_stock || material.available_stock >= material.min_stock) &&
          (!material.max_stock || material.available_stock <= material.max_stock));
      return matchesSearch && matchesStock;
    });
  }, [materials, search, stockFilter]);

  const openNew = () => {
    setEditing(null);
    setValues({ ...EMPTY_FORM });
    setQuickCategoryOpen(false);
    setCategoryDraft({ code: "", name: "", parent_id: "" });
    setCategoryError("");
    setNotice(null);
    setDialogOpen(true);
  };

  const openEdit = (material: MaterialRow) => {
    setEditing(material);
    setValues(toFormValues(material));
    setQuickCategoryOpen(false);
    setCategoryDraft({ code: "", name: "", parent_id: "" });
    setCategoryError("");
    setNotice(null);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setQuickCategoryOpen(false);
    setCategoryDraft({ code: "", name: "", parent_id: "" });
    setCategoryError("");
  };

  const updateValue = <K extends keyof FormValues>(
    key: K,
    value: FormValues[K]
  ) => setValues((current) => ({ ...current, [key]: value }));

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    const payload = toPayload(values);
    if (!payload.code || !payload.description || !payload.stock_unit) {
      setNotice({
        tone: "error",
        text: "Código, descripción y unidad son obligatorios.",
      });
      return;
    }
    if (
      !Number.isFinite(payload.min_stock) ||
      !Number.isFinite(payload.max_stock) ||
      payload.min_stock < 0 ||
      payload.max_stock < 0 ||
      (payload.max_stock > 0 && payload.max_stock < payload.min_stock)
    ) {
      setNotice({
        tone: "error",
        text: "Revisá los valores de stock mínimo y máximo.",
      });
      return;
    }
    if (!Number.isInteger(payload.lead_time_days) || payload.lead_time_days < 0) {
      setNotice({
        tone: "error",
        text: "El plazo de entrega debe ser un entero igual o mayor a cero.",
      });
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const result = editing
        ? await supabase
            .from("materials")
            .update({ ...payload, updated_by: userId })
            .eq("id", editing.id)
            .select(
              "id, code, description, stock_unit, category_id, min_stock, max_stock, lead_time_days, default_supplier_id, default_location_id, notes, active, updated_at"
            )
            .single()
        : await supabase
            .from("materials")
            .insert({ ...payload, created_by: userId, updated_by: userId })
            .select(
              "id, code, description, stock_unit, category_id, min_stock, max_stock, lead_time_days, default_supplier_id, default_location_id, notes, active, updated_at"
            )
            .single();

      if (result.error) {
        setNotice({
          tone: "error",
          text:
            result.error.code === "23505"
              ? "Ya existe un material con ese código."
              : result.error.message,
        });
        return;
      }

      const saved = {
        ...result.data,
        physical_stock: editing?.physical_stock ?? 0,
        available_stock: editing?.available_stock ?? 0,
      };
      setMaterials((current) =>
        editing
          ? current.map((item) => (item.id === editing.id ? saved : item))
          : [...current, saved].sort((a, b) => a.code.localeCompare(b.code))
      );
      closeDialog();
      setNotice({
        tone: "success",
        text: `Material ${saved.code} guardado correctamente.`,
      });
    } catch (err) {
      setNotice({
        tone: "error",
        text:
          err instanceof Error ? err.message : "No se pudo guardar el material.",
      });
    } finally {
      setSaving(false);
    }
  };

  const createCategory = async () => {
    const code = categoryDraft.code.trim().toUpperCase();
    const name = categoryDraft.name.trim();
    if (!code || !name) {
      setCategoryError("Completá el código y el nombre de la categoría.");
      return;
    }
    setCategorySaving(true);
    setCategoryError("");
    try {
      const { data, error } = await createClient()
        .from("material_categories")
        .insert({ code, name, parent_id: categoryDraft.parent_id || null, active: true })
        .select("id, code, name, parent_id")
        .single();
      if (error) {
        setCategoryError(error.message);
        return;
      }
      setCategoryOptions((current) => [...current, data].sort((a, b) => a.code.localeCompare(b.code)));
      updateValue("category_id", data.id);
      setCategoryDraft({ code: "", name: "", parent_id: "" });
      setQuickCategoryOpen(false);
    } catch (error) {
      setCategoryError(error instanceof Error ? error.message : "No se pudo crear la categoría.");
    } finally {
      setCategorySaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-strong">
            Maestro único
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground lg:text-3xl">
            Materiales
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Catálogo compartido con inventario, proveedor y ubicación principal.
          </p>
        </div>
        {canWrite && (
          <Button onClick={openNew}>
            <CirclePlus className="h-4 w-4" />
            Nuevo material
          </Button>
        )}
      </header>

      {notice && !dialogOpen && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
            notice.tone === "error"
              ? "border-[#f1c5c2] bg-white text-[#923b36]"
              : "border-[#b8d9bd] bg-brand-soft text-[#205b31]"
          }`}
        >
          {notice.tone === "error" ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          {notice.text}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Buscar materiales"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por código o descripción..."
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filtrar por estado de stock"
            value={stockFilter}
            onChange={(event) => setStockFilter(event.target.value)}
            className="h-9 rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="todos">Todos los stocks</option>
            <option value="sin-stock">Sin stock disponible</option>
            <option value="bajo-minimo">Bajo mínimo</option>
            <option value="normal">Stock normal</option>
          </select>
          <span className="text-xs text-muted-foreground">
            {filteredMaterials.length} de {materials.length}
          </span>
        </div>

        {filteredMaterials.length === 0 ? (
          <div className="px-4 py-14 text-center">
            <p className="font-medium text-foreground">
              {materials.length
                ? "No hay materiales que coincidan con el filtro."
                : "El maestro todavía está vacío."}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {materials.length
                ? "Probá cambiar la búsqueda o el estado de stock."
                : "Creá el primer material para comenzar a operar."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-[#f7f9f8] text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Código</th>
                  <th className="px-4 py-3 font-medium">Descripción</th>
                  <th className="px-4 py-3 font-medium">Unidad</th>
                  <th className="px-4 py-3 text-right font-medium">Disponible</th>
                  <th className="px-4 py-3 text-right font-medium">Mín. / Máx.</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  {canWrite && <th className="w-16 px-4 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredMaterials.map((material) => (
                  <tr key={material.id} className="transition-colors hover:bg-[#f9fbfa]">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-foreground">
                      {material.code}
                    </td>
                    <td className="max-w-[360px] px-4 py-3">
                      <span className="block truncate font-medium text-foreground">
                        {material.description}
                      </span>
                      {!material.active && (
                        <span className="text-xs text-muted-foreground">Inactivo</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {material.stock_unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <span className="font-semibold text-foreground">
                        {material.available_stock.toLocaleString("es-AR")}
                      </span>
                      <span className="ml-1 text-xs text-muted-foreground">
                        {material.stock_unit}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-muted-foreground">
                      {material.min_stock.toLocaleString("es-AR")} /{" "}
                      {material.max_stock.toLocaleString("es-AR")}
                    </td>
                    <td className="px-4 py-3">
                      <StockStatus material={material} />
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Editar ${material.code}`}
                          onClick={() => openEdit(material)}
                        >
                          <SquarePen className="h-4 w-4" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!saving) {
            if (open) setDialogOpen(true);
            else closeDialog();
          }
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto rounded-xl border border-border p-0">
          <div className="border-b border-border px-5 py-4">
            <DialogTitle>
              {editing ? `Editar ${editing.code}` : "Nuevo material"}
            </DialogTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              El stock disponible se consulta desde inventario; no se edita en el maestro.
            </p>
          </div>
          <form onSubmit={save} className="space-y-4 p-5">
            {notice?.tone === "error" && (
              <div role="alert" className="text-sm text-[#923b36]">
                {notice.text}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Código *">
                <Input
                  required
                  maxLength={100}
                  value={values.code}
                  onChange={(event) => updateValue("code", event.target.value)}
                />
              </Field>
              <div className="space-y-1.5">
                <Label htmlFor="material-stock-unit">Unidad *</Label>
                <div className="space-y-2">
                  <select
                    id="material-stock-unit"
                    value={stockUnitIsPreset ? values.stock_unit : "__custom__"}
                    onChange={(event) => updateValue("stock_unit", event.target.value === "__custom__" ? (stockUnitIsPreset ? "" : values.stock_unit) : event.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-[13px] text-foreground transition-colors focus-visible:outline-none focus-visible:border-brand-strong focus-visible:ring-3 focus-visible:ring-brand/15"
                  >
                    {STOCK_UNITS.map((group) => <optgroup key={group.group} label={group.group}>{group.values.map(([code, label]) => <option key={code} value={code}>{code} · {label}</option>)}</optgroup>)}
                    <option value="__custom__">Otra unidad…</option>
                  </select>
                  {!stockUnitIsPreset && <Input required maxLength={30} aria-label="Unidad personalizada" value={values.stock_unit} placeholder="Escribí la unidad (ej. BOBINA)" onChange={(event) => updateValue("stock_unit", event.target.value)} />}
                </div>
              </div>
            </div>
            <Field label="Descripción *">
              <Input
                required
                maxLength={500}
                value={values.description}
                onChange={(event) => updateValue("description", event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="material-category-select">Categoría</Label>
                  {canWrite && <button type="button" onClick={() => { setQuickCategoryOpen((open) => !open); setCategoryError(""); }} className="text-xs font-medium text-brand-strong transition-colors hover:text-[#1d6533]">{quickCategoryOpen ? "Cerrar" : "+ Nueva categoría"}</button>}
                </div>
                <SelectValue
                  id="material-category-select"
                  value={values.category_id}
                  options={categoryOptions}
                  onChange={(value) => updateValue("category_id", value)}
                  emptyLabel="Sin categoría"
                  hierarchical
                />
              </div>
              <Field label="Proveedor principal">
                <SelectValue
                  value={values.default_supplier_id}
                  options={suppliers}
                  onChange={(value) => updateValue("default_supplier_id", value)}
                  emptyLabel="Sin proveedor"
                />
              </Field>
              <Field label="Ubicación principal">
                <SelectValue
                  value={values.default_location_id}
                  options={locations}
                  onChange={(value) => updateValue("default_location_id", value)}
                  emptyLabel="Sin ubicación"
                />
              </Field>
              <Field label="Plazo de entrega (días)">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={values.lead_time_days}
                  onChange={(event) => updateValue("lead_time_days", event.target.value)}
                />
              </Field>
              <Field label="Stock mínimo">
                <Input
                  type="number"
                  min="0"
                  step="0.0001"
                  required
                  value={values.min_stock}
                  onChange={(event) => updateValue("min_stock", event.target.value)}
                />
              </Field>
              <Field label="Stock máximo (0 = sin límite)">
                <Input
                  type="number"
                  min="0"
                  step="0.0001"
                  required
                  value={values.max_stock}
                  onChange={(event) => updateValue("max_stock", event.target.value)}
                />
              </Field>
            </div>
            {quickCategoryOpen && (
              <div className="mrp-inline-enter grid gap-3 rounded-lg border border-border/70 bg-[#f8faf9] p-3 sm:grid-cols-2">
                <p className="sm:col-span-2 text-xs font-medium text-foreground">Crear categoría en el maestro</p>
                <Input aria-label="Código de nueva categoría" required maxLength={50} placeholder="Código, ej. CAT-01" value={categoryDraft.code} onChange={(event) => setCategoryDraft((draft) => ({ ...draft, code: event.target.value }))} />
                <Input aria-label="Nombre de nueva categoría" required maxLength={120} placeholder="Nombre de categoría" value={categoryDraft.name} onChange={(event) => setCategoryDraft((draft) => ({ ...draft, name: event.target.value }))} />
                <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                  <div className="min-w-[220px] flex-1 space-y-1"><Label htmlFor="new-category-parent" className="text-[11px]">Categoría superior</Label><SelectValue id="new-category-parent" value={categoryDraft.parent_id} options={categoryOptions} onChange={(parent_id) => setCategoryDraft((draft) => ({ ...draft, parent_id }))} emptyLabel="Sin categoría superior" hierarchical /></div>
                  <Button type="button" size="sm" onClick={createCategory} disabled={categorySaving || !canWrite}>{categorySaving ? "Creando…" : "Crear y seleccionar"}</Button>
                </div>
                {categoryError && <p role="alert" className="sm:col-span-2 text-xs text-red-700">{categoryError}</p>}
              </div>
            )}
            <Field label="Observaciones">
              <textarea
                value={values.notes}
                onChange={(event) => updateValue("notes", event.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={values.active}
                onChange={(event) => updateValue("active", event.target.checked)}
                 className="accent-brand"
              />
              Material activo
            </label>
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={closeDialog}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Guardando..." : "Guardar material"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {React.isValidElement(children)
        ? React.cloneElement(children, {
            id,
            "aria-label": label,
          } as React.HTMLAttributes<HTMLElement>)
        : children}
    </div>
  );
}

function SelectValue({
  id,
  value,
  options,
  onChange,
  emptyLabel,
  hierarchical = false,
}: {
  id?: string;
  value: string;
  options: MaterialOption[];
  onChange: (value: string) => void;
  emptyLabel: string;
  hierarchical?: boolean;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
    >
      <option value="">{emptyLabel}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {hierarchical && option.parent_id ? "↳ " : ""}{option.code} · {option.name}
        </option>
      ))}
    </select>
  );
}

function StockStatus({ material }: { material: MaterialRow }) {
  let label = "Normal";
  let color = "border-[#b8d9bd] bg-brand-soft text-[#205b31]";
  if (material.available_stock <= 0) {
    label = "Sin stock";
    color = "border-[#f1c5c2] bg-[#fff0ef] text-[#923b36]";
  } else if (
    material.min_stock > 0 &&
    material.available_stock < material.min_stock
  ) {
    label = "Bajo mínimo";
    color = "border-[#f0dfaa] bg-[#fff8e4] text-[#765b0d]";
  } else if (
    material.max_stock > 0 &&
    material.available_stock > material.max_stock
  ) {
    label = "Sobre máximo";
    color = "border-[#c8dce8] bg-[#f0f7fb] text-[#315d76]";
  }
  if (!material.active) label = "Inactivo";

  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${color}`}>
      {label}
    </span>
  );
}
