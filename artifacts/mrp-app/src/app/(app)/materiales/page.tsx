import { AlertCircle } from "lucide-react";
import { redirect } from "next/navigation";
import { MaterialsWorkspace } from "@/components/materials/materials-workspace";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const STOCK_LOOKUP_BATCH_SIZE = 100;

export default async function MaterialsPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login");

  const [
    { data: profile },
    { data: materials, error: materialsError },
    { data: categories, error: categoriesError },
    { data: suppliers, error: suppliersError },
    { data: locations, error: locationsError },
  ] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("materials")
      .select(
        "id, code, description, stock_unit, category_id, min_stock, max_stock, lead_time_days, default_supplier_id, default_location_id, notes, active, updated_at"
      )
      .order("code")
      .limit(1000),
    supabase
      .from("material_categories")
      .select("id, code, name, parent_id")
      .eq("active", true)
      .order("name"),
    supabase
      .from("suppliers")
      .select("id, code, name")
      .eq("active", true)
      .order("name"),
    supabase
      .from("locations")
      .select("id, code, name")
      .eq("active", true)
      .order("code"),
  ]);

  const queryError =
    materialsError || categoriesError || suppliersError || locationsError;
  if (queryError) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-[#f1c5c2] bg-white p-5 text-sm text-[#923b36]"
      >
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <strong>No se pudo cargar el maestro de materiales.</strong>
          <p className="mt-1">{queryError.message}</p>
        </div>
      </div>
    );
  }

  const materialIds = (materials ?? []).map((material) => material.id);
  const stockResults = await Promise.all(
    Array.from(
      { length: Math.ceil(materialIds.length / STOCK_LOOKUP_BATCH_SIZE) },
      (_, index) =>
        supabase
          .from("v_material_stock_summary")
          .select("material_id, physical_stock, available_stock")
          .in(
            "material_id",
            materialIds.slice(
              index * STOCK_LOOKUP_BATCH_SIZE,
              (index + 1) * STOCK_LOOKUP_BATCH_SIZE
            )
          )
    )
  );
  const stockError = stockResults.find((result) => result.error)?.error ?? null;
  const stockRows = stockResults.flatMap((result) => result.data ?? []);

  if (stockError) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-[#f1c5c2] bg-white p-5 text-sm text-[#923b36]"
      >
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <strong>No se pudo consultar el inventario.</strong>
          <p className="mt-1">{stockError.message}</p>
        </div>
      </div>
    );
  }

  const stockByMaterial = new Map(
    (stockRows ?? []).map((row) => [
      row.material_id,
      {
        physical: Number(row.physical_stock ?? 0),
        available: Number(row.available_stock ?? 0),
      },
    ])
  );
  const materialsWithStock = (materials ?? []).map((material) => ({
    ...material,
    physical_stock: stockByMaterial.get(material.id)?.physical ?? 0,
    available_stock: stockByMaterial.get(material.id)?.available ?? 0,
  }));

  return (
    <MaterialsWorkspace
      materials={materialsWithStock}
      categories={categories ?? []}
      suppliers={suppliers ?? []}
      locations={locations ?? []}
      canWrite={
        profile?.role === "admin" || profile?.role === "operador"
      }
      userId={user.id}
    />
  );
}
