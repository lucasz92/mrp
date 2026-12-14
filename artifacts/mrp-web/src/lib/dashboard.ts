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
      materialsRes,
      machinesRes,
      bomRes,
      prodRes,
      poRes,
      auditRes,
    ] = await Promise.all([
      supabase
        .from("materials")
        .select("stock, min_stock, max_stock, location_label, default_location_id"),
      supabase.from("machines").select("id", { count: "exact", head: true }),
      supabase.from("bom_items").select("id", { count: "exact", head: true }),
      supabase
        .from("production_orders")
        .select("id", { count: "exact", head: true })
        .not("status", "in", '("Cerrada","Cancelada")'),
      supabase
        .from("purchase_orders")
        .select("status, quantity, received_quantity, expected_date"),
      supabase
        .from("audit_logs")
        .select("id, actor_id, actor_email, action, entity_type, entity_id, summary, created_at")
        .order("created_at", { ascending: false })
        .limit(6),
    ]);

    if (materialsRes.error) {
      return {
        ...EMPTY_SUMMARY,
        connected: false,
        connectionError: materialsRes.error.message,
      };
    }

    const materials = materialsRes.data ?? [];
    let materialsWithoutStock = 0;
    let materialsLowMin = 0;
    let materialsNormal = 0;
    let materialsOverMax = 0;
    let materialsWithoutLocation = 0;

    for (const m of materials) {
      const stock = Number(m.stock ?? 0);
      const min = Number(m.min_stock ?? 0);
      const max = Number(m.max_stock ?? 0);
      const hasLocation = Boolean(m.location_label || m.default_location_id);

      if (stock > 0 && !hasLocation) materialsWithoutLocation++;
      if (stock <= 0) materialsWithoutStock++;
      else if (min > 0 && stock < min) materialsLowMin++;
      else if (max > 0 && stock > max) materialsOverMax++;
      else materialsNormal++;
    }

    const pos = poRes.data ?? [];
    let openPurchaseOrders = 0;
    let suggestedPurchaseOrders = 0;
    let overduePurchaseOrders = 0;

    for (const p of pos) {
      if (p.status === "Sugerida") {
        suggestedPurchaseOrders++;
        continue;
      }
      if (p.status === "Recibida" || p.status === "Cancelada") continue;
      const remaining = Math.max(0, Number(p.quantity) - Number(p.received_quantity));
      if (remaining > 0) {
        openPurchaseOrders++;
        if (p.expected_date && p.expected_date < todayIso) {
          overduePurchaseOrders++;
        }
      }
    }

    return {
      connected: true,
      connectionError: null,
      materialsTotal: materials.length,
      materialsWithoutStock,
      materialsLowMin,
      materialsNormal,
      materialsOverMax,
      materialsWithoutLocation,
      machinesCount: machinesRes.count ?? 0,
      bomItemsCount: bomRes.count ?? 0,
      openProductionOrders: prodRes.count ?? 0,
      openPurchaseOrders,
      suggestedPurchaseOrders,
      overduePurchaseOrders,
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
