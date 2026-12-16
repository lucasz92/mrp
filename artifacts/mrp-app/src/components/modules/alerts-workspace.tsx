"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Check, Eye, RotateCcw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export type AlertRecord = { id: string; title: string; description: string; alert_type: string; priority: string; status: string; entity_code: string | null; action_href: string | null; detected_at: string };
const priorityStyle: Record<string, string> = { critica: "bg-red-50 text-red-700", alta: "bg-orange-50 text-orange-700", media: "bg-amber-50 text-amber-700", baja: "bg-slate-100 text-slate-600" };

export function AlertsWorkspace({ initialRows }: { initialRows: AlertRecord[] }) {
  const router = useRouter(); const [busy, setBusy] = React.useState<string | null>(null); const [filter, setFilter] = React.useState("activas"); const [error, setError] = React.useState("");
  const rows = initialRows.filter((row) => filter === "todas" || (filter === "activas" ? ["abierta", "vista"].includes(row.status) : row.status === filter));
  const update = async (row: AlertRecord, status: string) => {
    setBusy(row.id); setError("");
    const now = new Date().toISOString();
    const { error: updateError } = await createClient().from("alerts").update({ status, ...(status === "vista" ? { seen_at: now } : {}), ...(["resuelta", "descartada"].includes(status) ? { resolved_at: now } : status === "abierta" ? { resolved_at: null } : {}) }).eq("id", row.id);
    if (updateError) setError(updateError.message); else router.refresh();
    setBusy(null);
  };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Centro de alertas</h2><p className="mt-1 text-sm text-muted-foreground">Atendé eventos operativos y seguí su estado hasta la resolución.</p></div><select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-9 rounded-lg border bg-white px-3 text-sm"><option value="activas">Activas</option><option value="abierta">Abiertas</option><option value="vista">Vistas</option><option value="resuelta">Resueltas</option><option value="descartada">Descartadas</option><option value="todas">Todas</option></select></div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">No se pudo actualizar: {error}</p>}
    <div className="space-y-2">{rows.map((row) => <article key={row.id} className="flex flex-wrap items-start gap-3 rounded-xl border bg-card p-4 shadow-sm"><span className="mt-0.5 rounded-lg bg-brand-soft p-2 text-brand-strong"><Bell className="h-4 w-4"/></span><div className="min-w-[220px] flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{row.title}</h3><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${priorityStyle[row.priority] ?? priorityStyle.media}`}>{row.priority}</span><span className="text-xs text-muted-foreground">{row.status}</span></div><p className="mt-1 text-sm text-muted-foreground">{row.description}</p><p className="mt-2 text-xs text-muted-foreground">{row.entity_code && <span className="mr-2 font-mono">{row.entity_code}</span>}{new Date(row.detected_at).toLocaleString("es-AR")}{row.action_href && <> · <Link className="text-brand-strong hover:underline" href={row.action_href}>Abrir módulo</Link></>}</p></div><div className="flex gap-1">{row.status === "abierta" && <Button variant="ghost" size="sm" title="Marcar vista" disabled={busy === row.id} onClick={() => update(row, "vista")}><Eye className="h-4 w-4"/></Button>}{["abierta", "vista"].includes(row.status) ? <><Button variant="ghost" size="sm" title="Resolver" disabled={busy === row.id} onClick={() => update(row, "resuelta")}><Check className="h-4 w-4 text-emerald-700"/></Button><Button variant="ghost" size="sm" title="Descartar" disabled={busy === row.id} onClick={() => update(row, "descartada")}><X className="h-4 w-4"/></Button></> : <Button variant="ghost" size="sm" title="Reabrir" disabled={busy === row.id} onClick={() => update(row, "abierta")}><RotateCcw className="h-4 w-4"/></Button>}</div></article>)}{rows.length === 0 && <div className="rounded-xl border bg-card p-14 text-center text-sm text-muted-foreground">No hay alertas en este filtro.</div>}</div>
  </div>;
}
