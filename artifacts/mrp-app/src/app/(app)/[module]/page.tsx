import { notFound } from "next/navigation";
import { NAV_ITEMS } from "@/lib/navigation";
import { StagePlaceholder } from "@/components/modules/stage-placeholder";
import { CatalogWorkspace, type CatalogKind } from "@/components/catalog/catalog-workspace";
import { LocationsWorkspace } from "@/components/inventory/locations-workspace";
import { createClient } from "@/lib/supabase/server";

export default async function ModulePlaceholderPage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  const item = NAV_ITEMS.find((nav) => nav.id === module && nav.href !== "/");

  if (!item) {
    notFound();
  }

  const catalogByModule: Partial<Record<string, CatalogKind>> = {
    proveedores: "suppliers",
    puestos: "workstations",
    inventario: "warehouses",
    categorias: "categories",
    estructuras: "machines",
  };
  const catalogKind = catalogByModule[module];

  if (catalogKind) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const [
      profile,
      { data: rows, error: rowsError },
      { data: parents, error: parentsError },
    ] = await Promise.all([
      user
        ? supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from(catalogKind === "suppliers"
          ? "suppliers"
          : catalogKind === "workstations"
            ? "workstations"
            : catalogKind === "warehouses"
              ? "warehouses"
              : "material_categories")
        .select("*")
        .order("code")
        .limit(2000),
      catalogKind === "categories"
        ? supabase.from("material_categories").select("id, code, name").eq("active", true).order("code")
        : Promise.resolve({ data: [], error: null }),
    ]);

    const queryError = rowsError || parentsError || profile.error;
    if (queryError) {
      return (
        <div role="alert" className="rounded-xl border border-[#f1c5c2] bg-white p-5 text-sm text-[#923b36]">
          <strong>No se pudo cargar {item.shortLabel.toLocaleLowerCase()}.</strong>
          <p className="mt-1">{queryError.message}</p>
        </div>
      );
    }

    return (
      <CatalogWorkspace
        kind={catalogKind}
        initialRows={(rows ?? []) as import("@/components/catalog/catalog-workspace").CatalogRow[]}
        parentOptions={(parents ?? []) as import("@/components/catalog/catalog-workspace").ParentOption[]}
        canWrite={profile.data?.role === "admin" || profile.data?.role === "operador"}
      />
    );
  }

  if (module === "ubicaciones") {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const [
      profile,
      { data: locations, error: locationsError },
      { data: warehouses, error: warehousesError },
      { data: categories, error: categoriesError },
    ] = await Promise.all([
      user
        ? supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("locations").select("*").order("code").limit(4000),
      supabase.from("warehouses").select("id, code, name, active").order("code"),
      supabase.from("material_categories").select("id, code, name").eq("active", true).order("code"),
    ]);

    const queryError = locationsError || warehousesError || categoriesError || profile.error;
    if (queryError) {
      return (
        <div role="alert" className="rounded-xl border border-[#f1c5c2] bg-white p-5 text-sm text-[#923b36]">
          <strong>No se pudo cargar las ubicaciones.</strong>
          <p className="mt-1">{queryError.message}</p>
        </div>
      );
    }

    const warehouseMap = new Map((warehouses ?? []).map((row) => [row.id, row.name]));
    const locationMap = new Map((locations ?? []).map((row) => [row.id, row.name]));
    const categoryMap = new Map((categories ?? []).map((row) => [row.id, row.name]));
    const rows = (locations ?? []).map((row) => ({
      ...row,
      warehouse_name: warehouseMap.get(row.warehouse_id) ?? "Depósito inactivo",
      parent_name: row.parent_id ? locationMap.get(row.parent_id) ?? null : null,
      category_name: row.restricted_category_id ? categoryMap.get(row.restricted_category_id) ?? null : null,
    }));

    return (
      <LocationsWorkspace
        initialRows={rows}
        warehouses={(warehouses ?? []).filter((row) => row.active)}
        categories={categories ?? []}
        canWrite={profile.data?.role === "admin" || profile.data?.role === "operador"}
      />
    );
  }

  return <StagePlaceholder item={item} />;
}
