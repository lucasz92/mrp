"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Calculator, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function MrpRunner({ canRun }: { canRun: boolean }) {
  const router = useRouter();
  const [running, setRunning] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [horizon, setHorizon] = React.useState("");
  const run = async () => {
    setRunning(true); setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("rpc_run_mrp", { p_horizon_date: horizon || null });
      if (error) throw error;
      setMessage("Cálculo MRP finalizado. Se actualizaron las sugerencias.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo ejecutar el cálculo.");
    } finally { setRunning(false); }
  };
  return <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4 shadow-sm">
    <div className="mr-auto"><div className="flex items-center gap-2 font-semibold"><Calculator className="h-4 w-4 text-brand-strong"/>Motor MRP</div><p className="mt-1 text-xs text-muted-foreground">Calcula faltantes netos considerando demanda, stock disponible y órdenes de compra abiertas.</p></div>
    <label className="grid gap-1 text-xs text-muted-foreground">Horizonte (opcional)<input type="date" value={horizon} onChange={(event) => setHorizon(event.target.value)} className="h-9 rounded-lg border px-3 text-sm text-foreground"/></label>
    <Button onClick={run} disabled={!canRun || running}><Play className="h-4 w-4"/>{running ? "Calculando…" : "Ejecutar cálculo"}</Button>
    {message && <p role="status" className="basis-full text-sm text-muted-foreground">{message}</p>}
    {!canRun && <p className="basis-full text-xs text-amber-700">Tu perfil puede consultar resultados, pero necesita rol Planificador, Comprador o Admin para ejecutar el motor.</p>}
  </div>;
}
