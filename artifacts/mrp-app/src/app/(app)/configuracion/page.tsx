import { AlertCircle, ShieldCheck } from "lucide-react";
import { UserManagement } from "@/components/settings/user-management";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return <p role="alert">La sesión ya no es válida. Iniciá sesión nuevamente.</p>;
  }

  const { data: currentProfile, error: currentError } = await supabase
    .from("profiles")
    .select("role, active")
    .eq("id", user.id)
    .maybeSingle();

  if (currentError) {
    return (
      <div role="alert" className="flex items-center gap-2 text-sm text-[#923b36]">
        <AlertCircle className="h-4 w-4" />
        No se pudo verificar el perfil: {currentError.message}
      </div>
    );
  }
  if (currentProfile?.role !== "admin" || !currentProfile.active) {
    return (
      <section className="max-w-xl rounded-xl border border-border bg-white p-6">
        <ShieldCheck className="mb-3 h-6 w-6 text-[#1C9B68]" />
        <h1 className="text-xl font-semibold">Configuración</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          La administración de usuarios está disponible solo para administradores.
        </p>
      </section>
    );
  }

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, active, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <div role="alert" className="flex items-center gap-2 text-sm text-[#923b36]">
        <AlertCircle className="h-4 w-4" />
        No se pudieron cargar los usuarios: {error.message}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="mb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1C9B68]">
          Administración
        </p>
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">
          Configuración
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Invitá usuarios y asigná los permisos de acceso del sistema.
        </p>
      </header>
      <UserManagement profiles={profiles ?? []} currentUserId={user.id} />
    </div>
  );
}
