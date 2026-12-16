"use client";

import * as React from "react";
import { AlertCircle, Check, MailPlus, Shield, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "operador" | "consulta";
  active: boolean;
  created_at: string;
};

export function UserManagement({
  profiles: initialProfiles,
  currentUserId,
}: {
  profiles: ProfileRow[];
  currentUserId: string;
}) {
  const [profiles, setProfiles] = React.useState(initialProfiles);
  const [email, setEmail] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [role, setRole] = React.useState<"operador" | "consulta">("operador");
  const [sending, setSending] = React.useState(false);
  const [updating, setUpdating] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const invite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    setSending(true);
    try {
      const response = await fetch("/mrp-api/admin/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, fullName, role }),
      });
      const result = (await response.json()) as {
        error?: string;
        email?: string;
        role?: ProfileRow["role"];
      };
      if (!response.ok) {
        setNotice({
          tone: "error",
          text: result.error ?? "No se pudo enviar la invitación.",
        });
        return;
      }

      setEmail("");
      setFullName("");
      setNotice({
        tone: "success",
        text: `Invitación enviada a ${result.email ?? email.trim()}.`,
      });
      window.location.reload();
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error ? error.message : "No se pudo enviar la invitación.",
      });
    } finally {
      setSending(false);
    }
  };

  const updateProfile = async (
    profile: ProfileRow,
    changes: Partial<Pick<ProfileRow, "role" | "active">>
  ) => {
    setNotice(null);
    setUpdating(profile.id);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error } = await createClient()
        .from("profiles")
        .update(changes)
        .eq("id", profile.id)
        .select("id, email, full_name, role, active, created_at")
        .single();

      if (error) {
        setNotice({ tone: "error", text: error.message });
        return;
      }
      setProfiles((current) =>
        current.map((item) => (item.id === profile.id ? data : item))
      );
      setNotice({
        tone: "success",
        text: `Permisos actualizados para ${profile.email}.`,
      });
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el perfil.",
      });
    } finally {
      setUpdating(null);
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
            notice.tone === "error"
              ? "border-[#f1c5c2] bg-white text-[#923b36]"
              : "border-[#b8d9bd] bg-brand-soft text-[#205b31]"
          }`}
        >
          {notice.tone === "error" ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          {notice.text}
        </div>
      )}

      <section className="rounded-xl border border-border bg-white">
        <div className="border-b border-border p-4">
          <div className="flex items-center gap-2">
            <MailPlus className="h-4 w-4 text-brand-strong" />
            <h2 className="font-semibold">Invitar usuario</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Supabase enviará un enlace por correo. Las invitaciones nuevas no reciben permisos hasta que el administrador los asigne.
          </p>
        </div>
        <form onSubmit={invite} className="grid gap-3 p-4 md:grid-cols-4">
          <Input
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="correo@empresa.com"
            aria-label="Correo de invitación"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Input
            maxLength={200}
            autoComplete="name"
            placeholder="Nombre (opcional)"
            aria-label="Nombre del usuario"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
          <select
            aria-label="Rol para la invitación"
            value={role}
            onChange={(event) =>
              setRole(event.target.value as "operador" | "consulta")
            }
            className="h-9 rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="operador">Operador</option>
            <option value="consulta">Consulta</option>
          </select>
          <Button type="submit" disabled={sending}>
            <MailPlus className="h-4 w-4" />
            {sending ? "Enviando..." : "Enviar invitación"}
          </Button>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-white">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <h2 className="font-semibold">Usuarios</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {profiles.length} perfiles · los cambios de acceso se aplican de inmediato
            </p>
          </div>
          <Badge variant="info">
            <Shield className="h-3 w-3" />
            Admin
          </Badge>
        </div>
        <div className="divide-y divide-border">
          {profiles.map((profile) => {
            const isSelf = profile.id === currentUserId;
            return (
              <div
                key={profile.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <div className="flex min-w-[180px] flex-1 items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#eef3f0] text-[#426253]">
                    <UserRound className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {profile.full_name || profile.email}
                      {isSelf && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          Vos
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {profile.email}
                    </p>
                  </div>
                </div>
                <select
                  aria-label={`Rol de ${profile.email}`}
                  value={profile.role}
                  disabled={isSelf || updating === profile.id}
                  onChange={(event) =>
                    updateProfile(profile, {
                      role: event.target.value as ProfileRow["role"],
                    })
                  }
                  className="h-9 rounded-md border border-input bg-white px-3 text-sm disabled:opacity-60"
                >
                  <option value="admin">Administrador</option>
                  <option value="operador">Operador</option>
                  <option value="consulta">Consulta</option>
                </select>
                <Button
                  type="button"
                  variant={profile.active ? "outline" : "secondary"}
                  size="sm"
                  disabled={isSelf || updating === profile.id}
                  onClick={() =>
                    updateProfile(profile, { active: !profile.active })
                  }
                >
                  {updating === profile.id
                    ? "Guardando..."
                    : profile.active
                      ? "Activo"
                      : "Desactivado"}
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
