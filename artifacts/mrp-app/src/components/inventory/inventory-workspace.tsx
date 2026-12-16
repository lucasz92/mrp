"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  CirclePlus,
  PackageCheck,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

type MaterialOption = {
  id: string;
  code: string;
  description: string;
  stock_unit: string;
  requires_lot_tracking: boolean;
};

type LocationOption = {
  id: string;
  code: string;
  name: string;
  warehouse_name: string;
  active: boolean;
};

type LotOption = {
  id: string;
  material_id: string;
  lot_number: string;
  expiration_date: string | null;
};

type BalanceRow = {
  balance_id: string;
  material_id: string;
  material_code: string;
  material_description: string;
  stock_unit: string;
  location_id: string;
  location_code: string;
  location_name: string;
  warehouse_name: string;
  lot_id: string | null;
  lot_number: string | null;
  stock_status: "disponible" | "cuarentena" | "rechazado";
  quantity: number;
  updated_at: string;
};

type MovementRow = {
  id: string;
  material_id: string;
  location_id: string;
  movement_type: string;
  quantity_delta: number;
  stock_status: string;
  reference_code: string | null;
  reason: string | null;
  created_at: string;
};

type MovementMode = "ingreso" | "egreso" | "ajuste" | "transferencia";

const EMPTY_FORM = {
  material_id: "",
  location_id: "",
  destination_location_id: "",
  lot_id: "",
  stock_status: "disponible" as "disponible" | "cuarentena" | "rechazado",
  quantity: "",
  reason: "",
  reference_code: "",
};

function formatQuantity(value: number, unit: string) {
  return `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 4 }).format(value)} ${unit}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function statusLabel(status: string) {
  if (status === "cuarentena") return "Cuarentena";
  if (status === "rechazado") return "Rechazado";
  return "Disponible";
}

export function InventoryWorkspace({
  initialBalances,
  initialMovements,
  materials,
  locations,
  lots,
  canWrite,
}: {
  initialBalances: BalanceRow[];
  initialMovements: MovementRow[];
  materials: MaterialOption[];
  locations: LocationOption[];
  lots: LotOption[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [view, setView] = React.useState<"stock" | "movements">("stock");
  const [query, setQuery] = React.useState("");
  const [mode, setMode] = React.useState<MovementMode>("ingreso");
  const [form, setForm] = React.useState({ ...EMPTY_FORM });
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const selectedMaterial = materials.find((item) => item.id === form.material_id);
  const materialLots = lots.filter((lot) => lot.material_id === form.material_id);
  const activeLocations = locations.filter((location) => location.active);

  const filteredBalances = React.useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return initialBalances;
    return initialBalances.filter((row) =>
      [
        row.material_code,
        row.material_description,
        row.location_code,
        row.location_name,
        row.warehouse_name,
        row.lot_number ?? "",
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [initialBalances, query]);

  const filteredMovements = React.useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return initialMovements;
    const materialMap = new Map(materials.map((item) => [item.id, item]));
    const locationMap = new Map(locations.map((item) => [item.id, item]));
    return initialMovements.filter((row) => {
      const material = materialMap.get(row.material_id);
      const location = locationMap.get(row.location_id);
      return [
        material?.code,
        material?.description,
        location?.code,
        location?.name,
        row.movement_type,
        row.reference_code,
        row.reason,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [initialMovements, locations, materials, query]);

  const setField = <K extends keyof typeof EMPTY_FORM>(
    key: K,
    value: (typeof EMPTY_FORM)[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const openMovement = (nextMode: MovementMode) => {
    setMode(nextMode);
    setForm({ ...EMPTY_FORM });
    setNotice(null);
    setDialogOpen(true);
  };

  const saveMovement = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    const quantity = Number(form.quantity);
    if (
      !Number.isFinite(quantity) ||
      quantity === 0 ||
      (mode !== "ajuste" && quantity < 0)
    ) {
      setNotice({
        tone: "error",
        text:
          mode === "ajuste"
            ? "La variación no puede ser cero. Usá un número negativo para descontar."
            : "Ingresá una cantidad mayor que cero.",
      });
      return;
    }
    if (!form.material_id || !form.location_id) {
      setNotice({ tone: "error", text: "Seleccioná un material y una ubicación." });
      return;
    }
    if (selectedMaterial?.requires_lot_tracking && !form.lot_id) {
      setNotice({ tone: "error", text: "Este material requiere seleccionar un lote." });
      return;
    }
    if (mode === "transferencia" && !form.destination_location_id) {
      setNotice({ tone: "error", text: "Seleccioná una ubicación de destino." });
      return;
    }
    if (mode === "transferencia" && form.location_id === form.destination_location_id) {
      setNotice({ tone: "error", text: "El origen y el destino deben ser distintos." });
      return;
    }
    if (!form.reason.trim()) {
      setNotice({ tone: "error", text: "El motivo es obligatorio para mantener la trazabilidad." });
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const result =
        mode === "transferencia"
          ? await supabase.rpc("rpc_transfer_stock", {
              p_material_id: form.material_id,
              p_from_location_id: form.location_id,
              p_to_location_id: form.destination_location_id,
              p_lot_id: form.lot_id || null,
              p_quantity: quantity,
              p_from_status: form.stock_status,
              p_to_status: form.stock_status,
              p_reason: form.reason.trim(),
              p_reference_type: "transferencia",
              p_reference_code: form.reference_code.trim() || null,
            })
          : await supabase.rpc("rpc_record_stock_movement", {
              p_material_id: form.material_id,
              p_location_id: form.location_id,
              p_lot_id: form.lot_id || null,
              p_stock_status: form.stock_status,
              p_movement_type:
                mode === "ingreso"
                  ? "ingreso_manual"
                  : mode === "egreso"
                    ? "egreso_manual"
                    : "ajuste_inventario",
              p_quantity_delta:
                mode === "egreso"
                  ? -quantity
                  : mode === "ajuste"
                    ? Number(form.quantity)
                    : quantity,
              p_reference_type: "operacion_manual",
              p_reference_code: form.reference_code.trim() || null,
              p_reason: form.reason.trim(),
            });

      if (result.error) throw result.error;
      setDialogOpen(false);
      setNotice({
        tone: "success",
        text:
          mode === "transferencia"
            ? "Transferencia registrada en el kardex."
            : "Movimiento registrado en el kardex.",
      });
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "No se pudo registrar el movimiento.",
      });
    } finally {
      setSaving(false);
    }
  };

  const modeLabel: Record<MovementMode, string> = {
    ingreso: "Registrar ingreso",
    egreso: "Registrar egreso",
    ajuste: "Ajuste de stock",
    transferencia: "Transferir stock",
  };

  const materialMap = new Map(materials.map((item) => [item.id, item]));
  const locationMap = new Map(locations.map((item) => [item.id, item]));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-strong">
            Control de existencias
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground lg:text-3xl">
            Inventario y movimientos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Consultá saldos por ubicación y registrá cada cambio con su motivo.
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openMovement("transferencia")}>
              <ArrowLeftRight className="h-4 w-4" /> Transferir
            </Button>
            <Button onClick={() => openMovement("ingreso")}>
              <CirclePlus className="h-4 w-4" /> Nuevo movimiento
            </Button>
          </div>
        )}
      </header>

      {notice && !dialogOpen && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            notice.tone === "error"
              ? "border-[#f1c5c2] bg-white text-[#923b36]"
              : "border-[#b8d9bd] bg-brand-soft text-[#205b31]"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Boxes className="h-4 w-4 text-[#16875b]" /> Posiciones con saldo
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight">{initialBalances.length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <PackageCheck className="h-4 w-4 text-[#16875b]" /> Materiales activos
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight">{materials.length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <ArrowLeftRight className="h-4 w-4 text-[#16875b]" /> Movimientos recientes
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight">{initialMovements.length}</div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-5">
            <CardTitle>Existencias</CardTitle>
            <div className="flex items-center gap-1 rounded-lg bg-secondary p-1">
              <button
                type="button"
                onClick={() => setView("stock")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${view === "stock" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                Saldos
              </button>
              <button
                type="button"
                onClick={() => setView("movements")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${view === "movements" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                Kardex
              </button>
            </div>
          </div>
          <span className="text-xs text-muted-foreground">
            {view === "stock" ? `${filteredBalances.length} posiciones` : `${filteredMovements.length} registros`}
          </span>
        </CardHeader>
        <div className="border-b border-border px-5 py-3">
          <div className="relative max-w-lg">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar material, lote o ubicación..."
              className="pl-9"
            />
          </div>
        </div>

        {view === "stock" ? (
          filteredBalances.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="bg-[#f8f9fa] text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3">Material</th>
                    <th className="px-5 py-3">Depósito / ubicación</th>
                    <th className="px-5 py-3">Lote</th>
                    <th className="px-5 py-3">Estado</th>
                    <th className="px-5 py-3 text-right">Saldo</th>
                    <th className="px-5 py-3">Actualizado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredBalances.map((row) => (
                    <tr key={row.balance_id} className="transition-colors hover:bg-[#f9fbfa]">
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-semibold text-foreground">{row.material_code}</div>
                        <div className="mt-0.5 max-w-[280px] truncate text-xs text-muted-foreground">{row.material_description}</div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-xs font-medium">{row.location_code} · {row.location_name}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{row.warehouse_name}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-muted-foreground">{row.lot_number ?? "—"}</td>
                      <td className="px-5 py-3">
                        <Badge variant={row.stock_status === "disponible" ? "ok" : row.stock_status === "cuarentena" ? "warn" : "bad"}>
                          {statusLabel(row.stock_status)}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums">
                        {formatQuantity(Number(row.quantity), row.stock_unit)}
                      </td>
                      <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(row.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <CardContent className="py-14 text-center">
              <PackageCheck className="mx-auto h-8 w-8 text-[#aab2ad]" />
              <p className="mt-3 text-sm font-medium">No hay existencias para mostrar</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Registrá un ingreso o revisá los filtros para encontrar saldos.
              </p>
            </CardContent>
          )
        ) : filteredMovements.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#f8f9fa] text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-5 py-3">Material</th>
                  <th className="px-5 py-3">Ubicación</th>
                  <th className="px-5 py-3">Movimiento</th>
                  <th className="px-5 py-3 text-right">Variación</th>
                  <th className="px-5 py-3">Motivo / referencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredMovements.map((row) => {
                  const material = materialMap.get(row.material_id);
                  const location = locationMap.get(row.location_id);
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-[#f9fbfa]">
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-muted-foreground">{formatDate(row.created_at)}</td>
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-semibold">{material?.code ?? "—"}</div>
                        <div className="mt-0.5 max-w-[220px] truncate text-xs text-muted-foreground">{material?.description ?? "Material"}</div>
                      </td>
                      <td className="px-5 py-3 text-xs">{location ? `${location.code} · ${location.name}` : "—"}</td>
                      <td className="px-5 py-3 text-xs">{row.movement_type.replaceAll("_", " ")}</td>
                      <td className={`px-5 py-3 text-right font-semibold tabular-nums ${Number(row.quantity_delta) < 0 ? "text-[#bd3d3d]" : "text-[#16875b]"}`}>
                        {Number(row.quantity_delta) > 0 ? "+" : ""}{new Intl.NumberFormat("es-AR", { maximumFractionDigits: 4 }).format(Number(row.quantity_delta))} {material?.stock_unit ?? ""}
                      </td>
                      <td className="px-5 py-3 text-xs text-muted-foreground">
                        <div className="max-w-[220px] truncate">{row.reason || "—"}</div>
                        {row.reference_code && <div className="mt-0.5 font-mono text-[10px]">Ref. {row.reference_code}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <CardContent className="py-14 text-center text-sm text-muted-foreground">
            Todavía no hay movimientos registrados.
          </CardContent>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto p-0">
          <div className="border-b border-border px-6 py-5 pr-14">
            <DialogTitle>{modeLabel[mode]}</DialogTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              El cambio se registra en una transacción y queda en el kardex inmutable.
            </p>
          </div>
          <form onSubmit={saveMovement} className="space-y-4 px-6 py-5">
            {notice && (
              <div role="alert" className="rounded-lg border border-[#f1c5c2] bg-[#fff7f6] px-3 py-2 text-xs text-[#923b36]">
                {notice.text}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="movement-material">Material</Label>
                <select
                  id="movement-material"
                  required
                  value={form.material_id}
                  onChange={(event) => {
                    setField("material_id", event.target.value);
                    setField("lot_id", "");
                  }}
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="">Seleccionar material</option>
                  {materials.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.description}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="movement-location">{mode === "transferencia" ? "Origen" : "Ubicación"}</Label>
                <select
                  id="movement-location"
                  required
                  value={form.location_id}
                  onChange={(event) => setField("location_id", event.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="">Seleccionar ubicación</option>
                  {activeLocations.map((location) => <option key={location.id} value={location.id}>{location.warehouse_name} · {location.code} · {location.name}</option>)}
                </select>
              </div>
              {mode === "transferencia" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="movement-destination">Destino</Label>
                  <select
                    id="movement-destination"
                    required
                    value={form.destination_location_id}
                    onChange={(event) => setField("destination_location_id", event.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="">Seleccionar destino</option>
                    {activeLocations.filter((location) => location.id !== form.location_id).map((location) => <option key={location.id} value={location.id}>{location.warehouse_name} · {location.code} · {location.name}</option>)}
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="movement-status">Estado del stock</Label>
                  <select
                    id="movement-status"
                    value={form.stock_status}
                    onChange={(event) => setField("stock_status", event.target.value as typeof form.stock_status)}
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="disponible">Disponible</option>
                    <option value="cuarentena">Cuarentena</option>
                    <option value="rechazado">Rechazado</option>
                  </select>
                </div>
              )}
              {selectedMaterial?.requires_lot_tracking && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="movement-lot">Lote requerido</Label>
                  <select
                    id="movement-lot"
                    required
                    value={form.lot_id}
                    onChange={(event) => setField("lot_id", event.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="">Seleccionar lote</option>
                    {materialLots.map((lot) => <option key={lot.id} value={lot.id}>{lot.lot_number}{lot.expiration_date ? ` · vence ${lot.expiration_date}` : ""}</option>)}
                  </select>
                  {materialLots.length === 0 && <p className="text-xs text-[#a66b00]">Este material requiere lote, pero todavía no hay lotes asociados.</p>}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="movement-quantity">{mode === "ajuste" ? "Variación (+ / −)" : `Cantidad (${selectedMaterial?.stock_unit ?? "unidad"})`}</Label>
                <Input
                  id="movement-quantity"
                  type="number"
                  step="0.0001"
                  min={mode === "ajuste" ? undefined : "0.0001"}
                  required
                  value={form.quantity}
                  onChange={(event) => setField("quantity", event.target.value)}
                  placeholder={mode === "ajuste" ? "Ej. 2 o -1.5" : "0"}
                />
                {mode === "ajuste" && <p className="text-[11px] text-muted-foreground">Usá un valor negativo para descontar del saldo.</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="movement-reference">Referencia (opcional)</Label>
                <Input
                  id="movement-reference"
                  value={form.reference_code}
                  onChange={(event) => setField("reference_code", event.target.value)}
                  placeholder="Remito, ticket o documento"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="movement-reason">Motivo</Label>
                <textarea
                  id="movement-reason"
                  required
                  value={form.reason}
                  onChange={(event) => setField("reason", event.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Describí por qué cambia el saldo"
                  className="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus:border-brand-strong focus:ring-3 focus:ring-brand/15"
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
              <Button variant="outline" type="button" onClick={() => setDialogOpen(false)} disabled={saving}>Cancelar</Button>
              <Button type="submit" disabled={saving || !canWrite}>
                {mode === "ingreso" ? <ArrowDownToLine className="h-4 w-4" /> : <ArrowUpFromLine className="h-4 w-4" />}
                {saving ? "Registrando…" : "Confirmar movimiento"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
