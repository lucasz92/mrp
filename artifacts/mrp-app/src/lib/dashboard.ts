import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { AuditLog, DashboardSummary } from "@/types/database";

const EMPTY_SUMMARY: DashboardSummary = {
  connected: false,
  connectionError: null,
  materialsTotal: 0,
  materialsWithoutStock: 0,
  materialsLowMin: 0,
  materialsNormal: 0,
  materialsOverMax: 0,
  materialsWithoutLocation: 0,
  machinesCount: 0,
  bomItemsCount: 0,
  openProductionOrders: 0,
  openPurchaseOrders: 0,
  suggestedPurchaseOrders: 0,
  overduePurchaseOrders: 0,
  recentAudit: [],
};

export async function getDashboardSummary(): Promise<DashboardSummary> {
  if (!isSupabaseConfigured()) {
    return EMPTY_SUMMARY;
  }

  try {
    const supabase = await createClient();
    const todayIso = new Date().toISOString().slice(0, 10);

    const [
      stockRes,
      materialsLocRes,
      machinesRes,
      bomRes,
      prodRes,
      poItemsRes,
      mrpSugRes,
      auditRes,
    ] = await Promise.all([
      supabase
        .from("v_material_stock_summary")
        .select("material_id, physical_stock, available_stock, min_stock, max_stock"),
      supabase
        .from("materials")
        .select("id, default_location_id")
        .eq("active", true),
      supabase.from("machines").select("id", { count: "exact", head: true }),
      supabase.from("bom_items").select("id", { count: "exact", head: true }),
      supabase
        .from("production_orders")
        .select("id", { count: "exact", head: true })
        .in("status", ["planificada", "liberada", "en_proceso"]),
      supabase
        .from("purchase_order_items")
        .select("purchase_order_id, ordered_stock_qty, received_stock_qty, expected_date, status, purchase_orders!inner(status)")
        .in("status", ["pendiente", "parcial"]),
      supabase
        .from("mrp_suggestions")
        .select("id", { count: "exact", head: true })
        .eq("status", "pendiente"),
      supabase
        .from("audit_logs")
        .select("id, actor_id, actor_email, action, entity_type, entity_id, summary, created_at")
        .order("created_at", { ascending: false })
        .limit(6),
    ]);

    if (stockRes.error) {
      return {
        ...EMPTY_SUMMARY,
        connected: false,
        connectionError: stockRes.error.message,
      };
    }

    const stockRows = stockRes.data ?? [];
    const locMap = new Map(
      (materialsLocRes.data ?? []).map((m) => [m.id, Boolean(m.default_location_id)])
    );

    let materialsWithoutStock = 0;
    let materialsLowMin = 0;
    let materialsNormal = 0;
    let materialsOverMax = 0;
    let materialsWithoutLocation = 0;

    for (const row of stockRows) {
      const available = Number(row.available_stock ?? 0);
      const physical = Number(row.physical_stock ?? 0);
      const min = Number(row.min_stock ?? 0);
      const max = Number(row.max_stock ?? 0);
      const hasDefaultLoc = locMap.get(row.material_id) ?? false;

      if (physical > 0 && !hasDefaultLoc) materialsWithoutLocation++;
      if (available <= 0) materialsWithoutStock++;
      else if (min > 0 && available < min) materialsLowMin++;
      else if (max > 0 && available > max) materialsOverMax++;
      else materialsNormal++;
    }

    const openPoIds = new Set<string>();
    const overduePoIds = new Set<string>();

    for (const item of poItemsRes.data ?? []) {
      const poObj = Array.isArray(item.purchase_orders)
        ? item.purchase_orders[0]
        : item.purchase_orders;
      if (!poObj || !["emitida", "parcial"].includes(poObj.status)) continue;

      const remaining = Math.max(
        0,
        Number(item.ordered_stock_qty) - Number(item.received_stock_qty)
      );
      if (remaining > 0) {
        openPoIds.add(item.purchase_order_id);
        if (item.expected_date && item.expected_date < todayIso) {
          overduePoIds.add(item.purchase_order_id);
        }
      }
    }

    return {
      connected: true,
      connectionError: null,
      materialsTotal: stockRows.length,
      materialsWithoutStock,
      materialsLowMin,
      materialsNormal,
      materialsOverMax,
      materialsWithoutLocation,
      machinesCount: machinesRes.count ?? 0,
      bomItemsCount: bomRes.count ?? 0,
      openProductionOrders: prodRes.count ?? 0,
      openPurchaseOrders: openPoIds.size,
      suggestedPurchaseOrders: mrpSugRes.count ?? 0,
      overduePurchaseOrders: overduePoIds.size,
      recentAudit: (auditRes.data ?? []) as AuditLog[],
    };
  } catch (err) {
    return {
      ...EMPTY_SUMMARY,
      connected: false,
      connectionError: err instanceof Error ? err.message : "Error de conexión con Supabase",
    };
  }
}
