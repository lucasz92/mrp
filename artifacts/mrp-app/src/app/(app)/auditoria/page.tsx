import { createClient } from "@/lib/supabase/server";
import { RecordsWorkspace, type RecordRow } from "@/components/modules/records-workspace";

export default async function AuditPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("audit_logs").select("id, created_at, actor_email, action, entity_type, entity_id, summary").order("created_at", { ascending: false }).limit(1000);
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-700">No se pudo cargar la auditoría: {error.message}</p>;
  const rows: RecordRow[] = (data ?? []).map((row) => ({ ...row, created_at: new Date(row.created_at).toLocaleString("es-AR") }));
  return <RecordsWorkspace title="Historial y auditoría" description="Últimos 1.000 eventos registrados. Los registros son inmutables y se pueden filtrar o exportar." columns={[{ key: "created_at", label: "Fecha" }, { key: "actor_email", label: "Usuario" }, { key: "action", label: "Acción" }, { key: "entity_type", label: "Entidad" }, { key: "entity_id", label: "ID de entidad" }, { key: "summary", label: "Detalle" }]} rows={rows} emptyLabel="Todavía no hay eventos de auditoría." exportName="auditoria.csv" />;
}
