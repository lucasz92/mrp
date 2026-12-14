import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/config";

const inviteSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().max(200).optional(),
  role: z.enum(["operador", "consulta"]),
});

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Solicitud no permitida." }, { status: 403 });
  }

  let input: z.infer<typeof inviteSchema>;
  try {
    input = inviteSchema.parse(await request.json());
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof z.ZodError
            ? error.issues[0]?.message ?? "Datos inválidos."
            : "El cuerpo de la solicitud no es JSON válido.",
      },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    return NextResponse.json({ error: "Se requiere una sesión activa." }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 500 });
  }
  if (profile?.role !== "admin" || !profile.active) {
    return NextResponse.json({ error: "Se requiere rol administrador." }, { status: 403 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return NextResponse.json(
      { error: "Falta SUPABASE_SERVICE_ROLE_KEY en el entorno del servidor." },
      { status: 503 }
    );
  }

  const { url } = getSupabaseEnv();
  const adminClient = createSupabaseAdminClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error: inviteError } =
    await adminClient.auth.admin.inviteUserByEmail(input.email, {
      data: { full_name: input.fullName || undefined },
      redirectTo: new URL("/auth/callback?next=/login", request.url).toString(),
    });

  if (inviteError) {
    return NextResponse.json({ error: inviteError.message }, { status: 400 });
  }
  if (!data.user) {
    return NextResponse.json(
      { error: "Supabase no devolvió el usuario invitado." },
      { status: 502 }
    );
  }

  const { error: roleError } = await adminClient
    .from("profiles")
    .update({ role: input.role })
    .eq("id", data.user.id);

  if (roleError) {
    const { error: rollbackError } = await adminClient.auth.admin.deleteUser(
      data.user.id
    );
    return NextResponse.json(
      {
        error: rollbackError
          ? `No se pudo asignar el rol (${roleError.message}) ni cancelar la invitación (${rollbackError.message}).`
          : `No se pudo asignar el rol; se canceló la invitación. ${roleError.message}`,
      },
      { status: 500 }
    );
  }

  const { error: auditError } = await adminClient.from("audit_logs").insert({
    actor_id: user.id,
    actor_email: user.email ?? null,
    action: "invite",
    entity_type: "profile",
    entity_id: data.user.id,
    summary: `Invitación de ${input.email} con rol ${input.role}`,
    after_data: { email: input.email, role: input.role },
  });
  if (auditError) {
    const { error: rollbackError } = await adminClient.auth.admin.deleteUser(
      data.user.id
    );
    return NextResponse.json(
      {
        error: rollbackError
          ? `No se pudo registrar la invitación (${auditError.message}) ni cancelarla (${rollbackError.message}).`
          : `No se pudo registrar la invitación; se canceló. ${auditError.message}`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { invited: true, email: data.user.email, role: input.role },
    { status: 201 }
  );
}
