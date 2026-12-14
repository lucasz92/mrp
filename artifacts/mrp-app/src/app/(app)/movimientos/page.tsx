import { AlertCircle } from "lucide-react";
import { InventoryWorkspace } from "@/components/inventory/inventory-workspace";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function MovementsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: profile },
    { data: materials, error: materialsError },
    { data: locations, error: locationsError },
    { data: lots, error: lotsError },
    { data: balances, error: balancesError },
    { data: movements, error: movementsError },
  ] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("materials")
      .select("id, code, description, stock_unit, requires_lot_tracking")
      .eq("active", true)
      .order("code")
      .limit(2000),
    supabase
      .from("locations")
      .select("id, code, name, active, warehouses(name)")
      .eq("active", true)
      .order("code"),
    supabase
      .from("material_lots")
      .select("id, material_id, lot_number, expiration_date")
      .order("received_date", { ascending: false })
      .limit(5000),
    supabase
      .from("v_inventory_by_location")
      .select(
        "balance_id, material_id, material_code, material_description, stock_unit, location_id, location_code, location_name, warehouse_name, lot_id, lot_number, stock_status, quantity, updated_at"
      )
      .order("material_code")
      .limit(5000),
    supabase
      .from("stock_movements")
      .select(
        "id, material_id, location_id, movement_type, quantity_delta, stock_status, reference_code, reason, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const queryError =
    materialsError ||
    locationsError ||
    lotsError ||
    balancesError ||
    movementsError;

  if (queryError) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-xl border border-[#f1c5c2] bg-white p-5 text-sm text-[#923b36]"
      >
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <strong>No se pudo cargar el inventario.</strong>
          <p className="mt-1">{queryError.message}</p>
        </div>
      </div>
    );
  }

  const canWrite = profile?.role === "admin" || profile?.role === "operador";
  const locationOptions = (locations ?? []).map((location) => {
    const warehouse = Array.isArray(location.warehouses)
      ? location.warehouses[0]
      : location.warehouses;
    return {
      id: location.id,
      code: location.code,
      name: location.name,
      active: location.active,
      warehouse_name: warehouse?.name ?? "Depósito",
    };
  });

  return (
    <InventoryWorkspace
      initialBalances={balances ?? []}
      initialMovements={movements ?? []}
      materials={materials ?? []}
      locations={locationOptions}
      lots={lots ?? []}
      canWrite={canWrite}
    />
  );
}
