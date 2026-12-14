"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Database, Lock, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = React.useState<"signin" | "recovery">("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const supabaseReady = isSupabaseConfigured();

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);

    if (!supabaseReady) {
      setError(
        "Configurá NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY para habilitar Supabase Auth."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      if (mode === "recovery") {
        const { error: recoveryError } =
          await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
          });
        if (recoveryError) {
          setError(recoveryError.message);
          return;
        }
        setMessage(
          "Si existe una cuenta con ese correo, recibirás instrucciones para restablecer la contraseña."
        );
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const next = params.get("next");
      let destination = "/";
      if (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) {
        const parsed = new URL(next, window.location.origin);
        if (parsed.origin === window.location.origin) destination = next;
      }
      router.replace(destination);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo completar la operación."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_0%,#e7f8ef_0%,#f7f8fa_48%,#f7f8fa_100%)] px-4 py-10">
      <div className="relative w-full max-w-[420px] space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#65e5a4] to-[#25b879] text-lg font-bold text-[#073b27] shadow-[0_5px_18px_rgba(36,157,105,0.2)]">
            M
          </div>
          <div>
            <div className="text-base font-semibold tracking-[-0.02em] text-[#202A25]">
              MRP <span className="text-[#138355]">Integral</span>
            </div>
            <div className="text-xs text-muted-foreground">
              Gestión de Materiales · Inventario · Compras
            </div>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              {mode === "signin" ? "Iniciar sesión" : "Recuperar contraseña"}
            </CardTitle>
            <span className="flex items-center gap-1.5 rounded-full border border-[#ccebd9] bg-[#f0fbf5] px-2.5 py-1 text-[10px] font-medium text-[#16875b]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#3ecf8e]" /> Acceso seguro
            </span>
          </CardHeader>
          <CardContent className="space-y-4">
            {!supabaseReady && (
              <div className="flex items-start gap-2.5 border-l-4 border-[#a67400] bg-[#fbf3da] px-3 py-2.5 text-xs text-[#6b4c00]">
                <Database className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Supabase aún no está conectado.</strong> Configurá
                  <code className="mx-1 font-mono">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>
                  y
                  <code className="mx-1 font-mono">
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                  </code>
                  para habilitar el inicio de sesión.
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 border-l-4 border-[#c44f48] bg-[#fff0ef] px-3 py-2.5 text-xs text-[#923b36]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {message && (
              <div
                role="status"
                className="border-l-4 border-[#1C9B68] bg-[#eaf7f0] px-3 py-2.5 text-xs text-[#1f5a3b]"
              >
                {message}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Correo electrónico</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="usuario@empresa.com"
                    className="pl-9"
                    autoComplete="email"
                  />
                </div>
              </div>

              {mode === "signin" && (
                <div className="space-y-1.5">
                  <Label htmlFor="password">Contraseña</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type="password"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Tu contraseña"
                      className="pl-9"
                      autoComplete="current-password"
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={loading || !supabaseReady}
              >
                {loading
                  ? "Procesando..."
                  : mode === "signin"
                    ? "Ingresar al sistema"
                    : "Enviar instrucciones"}
              </Button>
            </form>

            <div className="border-t border-[#e9edf1] pt-3 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "signin" ? "recovery" : "signin");
                  setError(null);
                  setMessage(null);
                }}
                className="font-semibold text-foreground underline underline-offset-4 hover:text-[#1C9B68]"
              >
                {mode === "signin"
                  ? "¿Olvidaste tu contraseña?"
                  : "Volver al inicio de sesión"}
              </button>
              <p className="mt-3">
                El acceso lo habilita un administrador. No hay registro público.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
