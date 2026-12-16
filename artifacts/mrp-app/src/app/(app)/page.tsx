import Link from "next/link";
import {
  AlertTriangle,
  Boxes,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Database,
  Factory,
  FileSpreadsheet,
  MapPin,
  Network,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { getDashboardSummary } from "@/lib/dashboard";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { formatDateTime, formatNumber, formatTodaySpanish } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabaseConfigured = isSupabaseConfigured();
  const summary = await getDashboardSummary();

  const onboardingSteps = [
    {
      step: 1,
      done: summary.connected,
      title: "Conectar Supabase",
      description:
        "Configurar NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY y ejecutar la migración SQL inicial.",
      href: "/login",
      cta: "Revisar conexión",
    },
    {
      step: 2,
      done: summary.materialsTotal > 0,
      title: "Cargar maestro de materiales",
      description:
        "Importar stock inicial desde Excel o dar de alta los códigos en el maestro compartido.",
      href: "/materiales",
      cta: "Ir a Materiales",
    },
    {
      step: 3,
      done: summary.bomItemsCount > 0,
      title: "Definir estructuras (BOM)",
      description:
        "Asociar qué materiales consume cada máquina y en qué puesto de trabajo.",
      href: "/estructuras",
      cta: "Ir a Estructuras",
    },
    {
      step: 4,
      done: summary.openProductionOrders > 0,
      title: "Planificar producción y MRP",
      description:
        "Crear órdenes de producción abiertas para calcular necesidades netas y reposiciones.",
      href: "/mrp",
      cta: "Ir a Plan MRP",
    },
  ];

  const firstPendingIndex = onboardingSteps.findIndex((s) => !s.done);

  const alerts: Array<{
    tone: "bad" | "warn" | "info";
    icon: "truck" | "cart" | "pin" | "db";
    text: string;
    href: string;
  }> = [];

  if (!supabaseConfigured) {
    alerts.push({
      tone: "warn",
      icon: "db",
      text: "Supabase aún no está configurado: definí las variables de entorno y aplicá 0001_initial_schema.sql",
      href: "/login",
    });
  } else if (summary.connectionError) {
    alerts.push({
      tone: "bad",
      icon: "db",
      text: `Error al consultar PostgreSQL en Supabase: ${summary.connectionError}`,
      href: "/login",
    });
  }

  if (summary.overduePurchaseOrders > 0) {
    alerts.push({
      tone: "bad",
      icon: "truck",
      text: `${summary.overduePurchaseOrders} ${
        summary.overduePurchaseOrders === 1
          ? "orden de compra venció"
          : "órdenes de compra vencieron"
      } su fecha prevista de entrega`,
      href: "/compras",
    });
  }

  if (summary.suggestedPurchaseOrders > 0) {
    alerts.push({
      tone: "warn",
      icon: "cart",
      text: `${summary.suggestedPurchaseOrders} ${
        summary.suggestedPurchaseOrders === 1
          ? "sugerencia de compra espera"
          : "sugerencias de compra esperan"
      } confirmación`,
      href: "/compras",
    });
  }

  if (summary.materialsWithoutLocation > 0) {
    alerts.push({
      tone: "info",
      icon: "pin",
      text: `${summary.materialsWithoutLocation} materiales con stock no tienen ubicación física asignada`,
      href: "/inventario",
    });
  }

  const totalForSegments = Math.max(1, summary.materialsTotal);
  const segments = [
    {
      key: "ok",
      label: "Normal",
      count: summary.materialsNormal,
      color: "var(--brand)",
      href: "/materiales",
    },
    {
      key: "over",
      label: "Sobre máximo",
      count: summary.materialsOverMax,
      color: "#265f7d",
      href: "/materiales",
    },
    {
      key: "low",
      label: "Bajo mínimo",
      count: summary.materialsLowMin,
      color: "#a67400",
      href: "/reposicion",
    },
    {
      key: "zero",
      label: "Sin stock",
      count: summary.materialsWithoutStock,
      color: "#c44f48",
      href: "/inventario",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Encabezado de página */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-strong">
            01 · Operación
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground lg:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatTodaySpanish()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/importar-exportar">
              <FileSpreadsheet className="h-4 w-4" />
              Importar Excel
            </Link>
          </Button>
          <Button asChild>
            <Link href="/produccion">
              <Factory className="h-4 w-4" />
              Planificar producción
            </Link>
          </Button>
        </div>
      </div>

      {/* Primeros pasos / Puesta en marcha */}
      {firstPendingIndex !== -1 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Puesta en marcha del sistema</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Etapa 1 lista · Conectá Supabase y avanzá módulo por módulo sin
                datos inventados
              </p>
            </div>
            <Badge variant="charcoal">Etapa 1 de 8</Badge>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {onboardingSteps.map((step, idx) => {
                const isCurrent = idx === firstPendingIndex;
                return (
                  <div
                    key={step.step}
                    className={`flex flex-col justify-between gap-3 border p-4 ${
                      step.done
                        ? "border-border bg-background/60 opacity-85"
                        : isCurrent
                          ? "border-2 border-[#14171a] bg-white"
                          : "border-dashed border-[#c4ccd4] bg-white"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center font-mono text-xs font-bold ${
                            step.done
                              ? "bg-brand text-white"
                              : isCurrent
                                ? "bg-brand text-white"
                                : "bg-[#14171a] text-white"
                          }`}
                        >
                          {step.done ? "✓" : step.step}
                        </span>
                        {step.done && <Badge variant="ok">Listo</Badge>}
                      </div>
                      <h4 className="text-sm font-bold text-foreground">
                        {step.title}
                      </h4>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {step.description}
                      </p>
                    </div>
                    {!step.done && (
                      <div>
                        <Button
                          variant={isCurrent ? "default" : "outline"}
                          size="sm"
                          asChild
                        >
                          <Link href={step.href}>{step.cta}</Link>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPIs principales */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/materiales"
          className="group flex flex-col gap-1 rounded-xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.035)] transition-all hover:-translate-y-0.5 hover:border-[#c9d6ce] hover:shadow-md"
        >
          <span className="text-[11px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
            Materiales en maestro
          </span>
          <span className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.05em] text-foreground">
            {formatNumber(summary.materialsTotal, 0)}
          </span>
          <span className="text-xs text-muted-foreground mt-1">
            {formatNumber(summary.materialsWithoutStock, 0)} sin stock
          </span>
        </Link>

        <Link
          href="/produccion"
          className="group flex flex-col gap-1 rounded-xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.035)] transition-all hover:-translate-y-0.5 hover:border-[#c9d6ce] hover:shadow-md"
        >
          <span className="text-[11px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
            Órdenes abiertas
          </span>
          <span className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.05em] text-foreground">
            {formatNumber(summary.openProductionOrders, 0)}
          </span>
          <span className="text-xs text-muted-foreground mt-1">
            {formatNumber(summary.machinesCount, 0)} máquinas con estructura
          </span>
        </Link>

        <Link
          href="/reposicion"
          className="group flex flex-col gap-1 rounded-xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.035)] transition-all hover:-translate-y-0.5 hover:border-[#c9d6ce] hover:shadow-md"
        >
          <span className="text-[11px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
            Bajo mínimo
          </span>
          <span
            className={`mt-1 text-[34px] font-semibold leading-none tracking-[-0.05em] ${
              summary.materialsLowMin > 0
                ? "text-[#a66b00]"
                : "text-foreground"
            }`}
          >
            {formatNumber(summary.materialsLowMin, 0)}
          </span>
          <span className="text-xs text-muted-foreground mt-1">
            candidatos a reposición
          </span>
        </Link>

        <Link
          href="/compras"
          className="group flex flex-col gap-1 rounded-xl border border-border bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.035)] transition-all hover:-translate-y-0.5 hover:border-[#c9d6ce] hover:shadow-md"
        >
          <span className="text-[11px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
            Compras atrasadas
          </span>
          <span
            className={`mt-1 text-[34px] font-semibold leading-none tracking-[-0.05em] ${
              summary.overduePurchaseOrders > 0
                ? "text-[#c44f48]"
                : "text-foreground"
            }`}
          >
            {formatNumber(summary.overduePurchaseOrders, 0)}
          </span>
          <span className="text-xs text-muted-foreground mt-1">
            {formatNumber(summary.openPurchaseOrders, 0)} OC abiertas
          </span>
        </Link>
      </div>

      {/* Paneles operativos en 2 columnas */}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Columna izquierda */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Para atender hoy</CardTitle>
              <Badge variant={alerts.length > 0 ? "warn" : "ok"}>
                {alerts.length}{" "}
                {alerts.length === 1 ? "alerta" : "alertas"}
              </Badge>
            </CardHeader>
            <CardContent>
              {alerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-6 text-center">
                  <CheckCircle2 className="h-7 w-7 text-brand-strong" />
                  <div className="text-sm font-bold text-foreground">
                    Sin alertas pendientes
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Cuando haya compras atrasadas, sugerencias de OC o materiales
                    sin ubicación, aparecerán acá.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {alerts.map((alert) => {
                    const borderTone =
                      alert.tone === "bad"
                        ? "border-l-[#c44f48]"
                        : alert.tone === "warn"
                          ? "border-l-[#a67400]"
                          : "border-l-[#265f7d]";

                    return (
                      <li key={alert.text}>
                        <Link
                          href={alert.href}
                          className={`flex items-center gap-3 border border-border border-l-4 ${borderTone} bg-white px-3.5 py-2.5 text-[13px] text-foreground hover:bg-secondary transition-colors`}
                        >
                          {alert.icon === "db" && (
                            <Database className="h-4 w-4 shrink-0 text-[#454d55]" />
                          )}
                          {alert.icon === "truck" && (
                            <Truck className="h-4 w-4 shrink-0 text-[#c44f48]" />
                          )}
                          {alert.icon === "cart" && (
                            <ShoppingCart className="h-4 w-4 shrink-0 text-[#a67400]" />
                          )}
                          {alert.icon === "pin" && (
                            <MapPin className="h-4 w-4 shrink-0 text-[#265f7d]" />
                          )}
                          <span className="flex-1">{alert.text}</span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Accesos directos a módulos</CardTitle>
              <span className="font-mono text-[11px] text-muted-foreground">
                Maestro único compartido
              </span>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {[
                  {
                    href: "/materiales",
                    title: "Maestro de materiales",
                    sub: "Códigos, stock, mín/máx y proveedores",
                    icon: Boxes,
                    stage: "Etapa 2",
                  },
                  {
                    href: "/estructuras",
                    title: "Estructuras (BOM)",
                    sub: "Máquinas, puestos y capacidad armable",
                    icon: Network,
                    stage: "Etapa 3",
                  },
                  {
                    href: "/mrp",
                    title: "Plan MRP y necesidades",
                    sub: "Cálculo de faltantes y pedido semanal",
                    icon: Calculator,
                    stage: "Etapa 4",
                  },
                  {
                    href: "/compras",
                    title: "Compras y recepciones",
                    sub: "Órdenes de compra e ingresos a stock",
                    icon: ShoppingCart,
                    stage: "Etapa 5",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-start gap-3 border border-border bg-white p-3 hover:border-[#14171a] hover:bg-secondary/50 transition-colors"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#17201b] text-white">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-foreground truncate">
                            {item.title}
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                            {item.stage}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {item.sub}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Columna derecha */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Estado de los materiales</CardTitle>
              <span className="font-mono text-xs text-muted-foreground">
                {formatNumber(summary.materialsTotal, 0)} códigos
              </span>
            </CardHeader>
            <CardContent>
              {summary.materialsTotal === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  Sin materiales cargados en la base de datos.
                </div>
              ) : (
                <>
                  <div
                    className="mb-3 flex h-3.5 w-full overflow-hidden bg-[#e0e8e3]"
                    role="img"
                    aria-label="Distribución de estados de materiales"
                  >
                    {segments.map((seg) =>
                      seg.count > 0 ? (
                        <div
                          key={seg.key}
                          style={{
                            width: `${(seg.count / totalForSegments) * 100}%`,
                            backgroundColor: seg.color,
                          }}
                          title={`${seg.label}: ${seg.count}`}
                          className="h-full border-r-2 border-white last:border-r-0"
                        />
                      ) : null
                    )}
                  </div>
                  <ul className="divide-y divide-[#e9edf1]">
                    {segments.map((seg) => (
                      <li key={seg.key}>
                        <Link
                          href={seg.href}
                          className="flex items-center gap-2.5 py-2 text-[13px] hover:bg-secondary/60 px-1"
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="flex-1 text-foreground">
                            {seg.label}
                          </span>
                          <span className="font-mono font-bold text-foreground">
                            {formatNumber(seg.count, 0)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Actividad reciente</CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/auditoria">Ver auditoría</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {summary.recentAudit.length === 0 ? (
                <div className="flex items-center gap-2.5 py-5 text-xs text-muted-foreground">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Todavía no hay registros en <code className="font-mono">audit_logs</code>.
                  </span>
                </div>
              ) : (
                <ul className="divide-y divide-[#e9edf1]">
                  {summary.recentAudit.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-baseline justify-between gap-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground">
                          {entry.action}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          {entry.summary}
                        </span>
                      </div>
                      <time className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(entry.created_at)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
