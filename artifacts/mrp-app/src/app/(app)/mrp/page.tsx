import { createClient } from "@/lib/supabase/server";
import { RecordsWorkspace, type RecordRow } from "@/components/modules/records-workspace";
import { MrpRunner } from "@/components/modules/mrp-runner";

export default async function MrpPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: profile }, { data: run, error: runError }] = await Promise.all([
    user ? supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("mrp_runs").select("id, run_at, horizon_date, orders_evaluated, suggestions_created").order("run_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { data: suggestions, error: suggestionsError } = run
    ? await supabase.from("mrp_suggestions").select("id, material_id, demand_source, required_stock_qty, suggested_purchase_qty, purchase_unit, need_date, suggested_order_date, status, material:materials(code, description), supplier:suppliers(name)").eq("mrp_run_id", run.id).order("suggested_order_date")
    : { data: [], error: null };
  const error = runError || suggestionsError;
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-700">No se pudo cargar el plan MRP: {error.message}</p>;
  const rows: RecordRow[] = (suggestions ?? []).map((row) => {
    const relation = (value: unknown): { code?: string; description?: string; name?: string } | null => Array.isArray(value) ? value[0] ?? null : value as { code?: string; description?: string; name?: string } | null;
    const material = relation(row.material); const supplier = relation(row.supplier);
    return { ...row, material: `${material?.code ?? ""} ${material?.description ?? ""}`.trim(), supplier: supplier?.name ?? "Sin proveedor", need_date: row.need_date, suggested_order_date: row.suggested_order_date };
  });
  const canRun = ["admin", "planificador", "comprador"].includes(profile?.role ?? "");
  return <div className="space-y-5">
    <MrpRunner canRun={canRun}/>
    {run && <p className="text-xs text-muted-foreground">Última corrida: {new Date(run.run_at).toLocaleString("es-AR")} · {run.orders_evaluated} órdenes revisadas · {run.suggestions_created} sugerencias</p>}
    <RecordsWorkspace title="Sugerencias de compra" description="Resultado de la corrida más reciente. Las cantidades ya descuentan stock libre y compras pendientes." columns={[{ key: "material", label: "Material" }, { key: "demand_source", label: "Origen" }, { key: "supplier", label: "Proveedor" }, { key: "required_stock_qty", label: "Necesidad neta" }, { key: "suggested_purchase_qty", label: "Cantidad sugerida" }, { key: "purchase_unit", label: "Unidad" }, { key: "need_date", label: "Fecha necesaria" }, { key: "suggested_order_date", label: "Emitir antes de" }, { key: "status", label: "Estado" }]} rows={rows} emptyLabel="Ejecutá el motor para calcular sugerencias." exportName="sugerencias-mrp.csv" />
  </div>;
}
