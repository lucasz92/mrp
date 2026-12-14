import Link from "next/link";
import { ArrowLeft, CheckSquare, Database, Layers } from "lucide-react";
import type { NavItem } from "@/lib/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function StagePlaceholder({ item }: { item: NavItem }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#1C9B68] mb-1.5">
            0{item.groupIndex} · {item.group}
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-foreground uppercase">
            {item.label}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground max-w-2xl">
            {item.description}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="charcoal">Etapa {item.stage}</Badge>
          <Button variant="outline" size="sm" asChild>
            <Link href="/">
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver al Dashboard
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[#1C9B68]" />
              Alcance planificado del módulo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-[13.5px] text-foreground">
              {item.plannedCapabilities.map((cap) => (
                <li
                  key={cap}
                  className="flex items-start gap-2.5 border-b border-[#e9edf1] pb-2.5 last:border-0 last:pb-0"
                >
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#1C9B68]" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#1C9B68]" />
              Tablas compartidas en PostgreSQL
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-[13px] text-muted-foreground">
              Este módulo operará directamente sobre el maestro único y el esquema
              relacional ya definido en{" "}
              <code className="font-mono text-xs bg-secondary px-1.5 py-0.5 text-foreground">
                supabase/migrations/0001_initial_schema.sql
              </code>
              .
            </p>
            <div className="flex flex-wrap gap-2">
              {item.tables.map((table) => (
                <Badge key={table} variant="default">
                  public.{table}
                </Badge>
              ))}
            </div>
            <div className="flex items-center gap-2.5 border-l-4 border-[#14171a] bg-secondary px-3.5 py-2.5 text-xs text-foreground">
              <Layers className="h-4 w-4 shrink-0 text-[#1C9B68]" />
              <span>
                En la Etapa 1 quedó lista la estructura base, autenticación y
                navegación. Este módulo se implementará y verificará en la{" "}
                <strong>Etapa {item.stage}</strong>.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
