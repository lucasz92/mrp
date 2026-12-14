import { createClient } from "@/lib/supabase/server";
import { AlertsWorkspace, type AlertRecord } from "@/components/modules/alerts-workspace";

export default async function AlertsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("alerts").select("id, title, description, alert_type, priority, status, entity_code, action_href, detected_at").order("detected_at", { ascending: false }).limit(1000);
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-700">No se pudieron cargar las alertas: {error.message}</p>;
  return <AlertsWorkspace initialRows={(data ?? []) as AlertRecord[]} />;
}
