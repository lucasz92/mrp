"use client";

import * as React from "react";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

export type RecordRow = Record<string, string | number | null>;

function csvValue(value: unknown) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function RecordsWorkspace({
  title,
  description,
  columns,
  rows,
  emptyLabel,
  exportName,
}: {
  title: string;
  description: string;
  columns: { key: string; label: string }[];
  rows: RecordRow[];
  emptyLabel: string;
  exportName: string;
}) {
  const [query, setQuery] = React.useState("");
  const filtered = React.useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => columns.some(({ key }) => String(row[key] ?? "").toLocaleLowerCase().includes(needle)));
  }, [columns, query, rows]);

  const download = () => {
    const content = [columns.map((column) => csvValue(column.label)).join(","), ...filtered.map((row) => columns.map(({ key }) => csvValue(row[key])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${content}`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = exportName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return <section className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h2 className="text-xl font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
      <div className="flex gap-2">
        <label className="flex h-9 items-center gap-2 rounded-lg border bg-white px-3 text-muted-foreground"><Search className="h-4 w-4"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filtrar registros" className="w-44 bg-transparent text-sm text-foreground outline-none" /></label>
        <Button variant="outline" onClick={download} disabled={!filtered.length}><Download className="h-4 w-4"/>Exportar CSV</Button>
      </div>
    </header>
    <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-secondary/70 text-[11px] uppercase tracking-wide text-muted-foreground"><tr>{columns.map((column) => <th key={column.key} className="px-4 py-3 font-semibold">{column.label}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{filtered.map((row, index) => <tr key={String(row.id ?? index)} className="hover:bg-secondary/40">{columns.map(({ key }) => <td key={key} className="max-w-[360px] px-4 py-3 align-top text-foreground"><span className="line-clamp-2 break-words">{String(row[key] ?? "—")}</span></td>)}</tr>)}</tbody>
      </table>
      {filtered.length === 0 && <div className="p-12 text-center text-sm text-muted-foreground">{rows.length ? "No hay resultados para ese filtro." : emptyLabel}</div>}
      <div className="border-t px-4 py-2 text-xs text-muted-foreground">{filtered.length} de {rows.length} registros</div>
    </div>
  </section>;
}
