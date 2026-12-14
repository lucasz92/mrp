import { createClient } from "@/lib/supabase/server";
import { RecordsWorkspace, type RecordRow } from "@/components/modules/records-workspace";

export default async function ReportsPage() {
  const supabase = await createClient();
  const [{ data: stock, error: stockError }, { data: movements, error: movementsError }] = await Promise.all([
    supabase.from("v_material_stock_summary").select("material_id, code, description, stock_unit, min_stock, max_stock, physical_stock, usable_stock, quarantine_stock, reserved_stock, available_stock, incoming_stock").order("code").limit(5000),
    supabase.from("stock_movements").select("id, created_at, movement_type, reference_code, reason, quantity_delta, material:materials(code, description), location:locations(code, name)").order("created_at", { ascending: false }).limit(1000),
  ]);
  const error = stockError || movementsError;
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-700">No se pudieron cargar los reportes: {error.message}</p>;
  const stockRows: RecordRow[] = (stock ?? []).map((row) => ({ ...row }));
  const movementRows: RecordRow[] = (movements ?? []).map((row) => {
    const relation = (value: unknown): { code?: string; description?: string; name?: string } | null => Array.isArray(value) ? value[0] ?? null : value as { code?: string; description?: string; name?: string } | null;
    const material = relation(row.material);
    const location = relation(row.location);
    return { ...row, created_at: new Date(row.created_at).toLocaleString("es-AR"), material: `${material?.code ?? ""} ${material?.description ?? ""}`.trim(), location: `${location?.code ?? ""} ${location?.name ?? ""}`.trim() };
  });
  return <div className="space-y-10">
    <RecordsWorkspace title="Existencias por material" description="Stock físico, utilizable, reservado, en cuarentena, disponible y pendiente de recibir." columns={[{ key: "code", label: "Código" }, { key: "description", label: "Material" }, { key: "stock_unit", label: "Unidad" }, { key: "physical_stock", label: "Físico" }, { key: "usable_stock", label: "Utilizable" }, { key: "reserved_stock", label: "Reservado" }, { key: "available_stock", label: "Disponible" }, { key: "incoming_stock", label: "En camino" }, { key: "min_stock", label: "Mínimo" }, { key: "max_stock", label: "Máximo" }]} rows={stockRows} emptyLabel="No hay materiales para reportar." exportName="existencias.csv" />
    <RecordsWorkspace title="Últimos movimientos" description="Libro de movimientos recientes, con referencia, material, ubicación y motivo." columns={[{ key: "created_at", label: "Fecha" }, { key: "movement_type", label: "Tipo" }, { key: "material", label: "Material" }, { key: "location", label: "Ubicación" }, { key: "quantity_delta", label: "Variación" }, { key: "reference_code", label: "Referencia" }, { key: "reason", label: "Motivo" }]} rows={movementRows} emptyLabel="Todavía no hay movimientos registrados." exportName="movimientos.csv" />
  </div>;
}
