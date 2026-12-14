"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Database, Lock, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = React.useState<"signin" | "signup">("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const supabaseReady = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("tu-proyecto.supabase.co")
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!supabaseReady) {
      setError(
        "Configurá NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY para habilitar Supabase Auth."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        router.push("/");
        router.refresh();
      } else {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || undefined },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        setMessage(
          "Cuenta creada. Si tu proyecto tiene verificación de correo activada, revisá tu casilla para confirmar."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo completar la operación."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-[420px] space-y-5">
        {/* Encabezado de marca */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center bg-[#c8322c] font-mono text-lg font-bold text-white">
            M
          </div>
          <div>
            <div className="font-mono text-base font-bold uppercase tracking-[0.16em] text-[#14171a]">
              MRP INTEGRAL
            </div>
            <div className="text-xs uppercase tracking-[0.06em] text-muted-foreground">
              Gestión de Materiales · Inventario · Compras
            </div>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              {mode === "signin" ? "Iniciar sesión" : "Crear cuenta"}
            </CardTitle>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Supabase Auth
            </span>
          </CardHeader>
          <CardContent className="space-y-4">
            {!supabaseReady && (
              <div className="flex items-start gap-2.5 border-l-4 border-[#a67400] bg-[#fbf3da] px-3 py-2.5 text-xs text-[#6b4c00]">
                <Database className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <strong>Supabase aún no está conectado.</strong> Cargá las
                  variables{" "}
                  <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> y{" "}
                  <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                  para activar el inicio de sesión real.
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 border-l-4 border-[#c8322c] bg-[#fae8e7] px-3 py-2.5 text-xs text-[#a32520]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div className="border-l-4 border-[#256f49] bg-[#eaf4ee] px-3 py-2.5 text-xs text-[#1f5a3b]">
                {message}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="fullName">Nombre completo</Label>
                  <Input
                    id="fullName"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. Laura Gómez"
                    autoComplete="name"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">Correo electrónico</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@empresa.com"
                    className="pl-9"
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Contraseña</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="pl-9"
                    autoComplete={
                      mode === "signin" ? "current-password" : "new-password"
                    }
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading
                  ? "Procesando..."
                  : mode === "signin"
                    ? "Ingresar al sistema"
                    : "Registrar usuario"}
              </Button>
            </form>

            <div className="flex items-center justify-between border-t border-[#e9edf1] pt-3 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "signin" ? "signup" : "signin");
                  setError(null);
                  setMessage(null);
                }}
                className="font-semibold text-foreground underline underline-offset-4 hover:text-[#c8322c] cursor-pointer"
              >
                {mode === "signin"
                  ? "Crear cuenta nueva"
                  : "Ya tengo cuenta, iniciar sesión"}
              </button>

              {!supabaseReady && (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#c8322c]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Ver tablero
                </Link>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
