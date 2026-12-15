import { redirect } from "next/navigation";
import { ImportWorkspace } from "@/components/import/import-workspace";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const canWrite =
    profile?.role === "admin" || profile?.role === "operador";

  const { data: batches } = await supabase
    .from("import_batches")
    .select(
      "id, file_name, import_kind, status, total_rows, created_count, updated_count, unchanged_count, skipped_count, error_count, created_at, reverted_at"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <ImportWorkspace
      canWrite={canWrite}
      initialBatches={batches ?? []}
    />
  );
}
