"use client";

import * as React from "react";
import { AlertCircle, Check, Download, FileSpreadsheet, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type RawRow = Record<string, unknown>;
type PreviewRow = RawRow & {
  code: string;
  description?: string;
  stock_unit?: string;
};
type BatchRow = {
  id: string;
  file_name: string;
  status: "aplicada" | "parcialmente_revertida" | "revertida";
  total_rows: number;
  created_count: number;
  updated_count: number;
  unchanged_count: number;
  skipped_count: number;
  error_count: number;
  created_at: string;
  reverted_at: string | null;
};

const fieldAliases: Record<string, string[]> = {
  code: ["code", "codigo", "código", "cod", "material_code"],
  description: ["description", "descripcion", "descripción", "material"],
  stock_unit: ["stock_unit", "unit", "unidad"],
  min_stock: ["min_stock", "stock_min", "mínimo", "minimo", "min"],
  max_stock: ["max_stock", "stock_max", "máximo", "maximo", "max"],
  lead_time_days: ["lead_time_days", "lead_time", "plazo_dias", "plazo"],
  notes: ["notes", "observaciones", "observacion", "observación"],
  active: ["active", "activo", "estado"],
  category_code: ["category_code", "categoria", "categoría", "category"],
  supplier_code: ["supplier_code", "proveedor", "supplier"],
  location_code: ["location_code", "ubicacion", "ubicación", "location"],
};

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function mapRow(row: RawRow): RawRow {
  const normalized: RawRow = {};
  for (const [key, value] of Object.entries(row)) {
    normalized[normalizeHeader(key)] = value;
  }
  const mapped: RawRow = {};
  for (const [field, aliases] of Object.entries(fieldAliases)) {
    const alias = aliases.find((candidate) =>
      Object.prototype.hasOwnProperty.call(normalized, normalizeHeader(candidate))
    );
    if (alias) mapped[field] = normalized[normalizeHeader(alias)];
  }
  return mapped;
}

function csvToRows(text: string): RawRow[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return [];
  const parseLine = (line: string) => {
    const cells: string[] = [];
    let current = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"' && quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === "," && !quoted) {
        cells.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
    cells.push(current.trim());
    return cells;
  };
  const headers = parseLine(lines[0]).map((header) => normalizeHeader(header));
  return lines.slice(1).map((line) => {
    const values = parseLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
  });
}

async function parseWorkbook(file: File): Promise<RawRow[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    return csvToRows(await file.text());
  }
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];
  const headers = (worksheet.getRow(1).values as unknown[]).slice(1).map((value) => String(value ?? ""));
  const rows: RawRow[] = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = (row.values as unknown[]).slice(1);
    rows.push(Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
  });
  return rows;
}

function normalizeActive(value: unknown) {
  if (value === null || value === undefined || String(value).trim() === "") return "";
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "si", "sí", "activo", "activa"].includes(normalized)) return "true";
  if (["false", "0", "no", "inactivo", "inactiva"].includes(normalized)) return "false";
  return String(value);
}

export function ImportWorkspace({
  canWrite,
  initialBatches,
}: {
  canWrite: boolean;
  initialBatches: BatchRow[];
}) {
  const [rawRows, setRawRows] = React.useState<RawRow[]>([]);
  const [fileName, setFileName] = React.useState("");
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [batches, setBatches] = React.useState(initialBatches);
  const [loading, setLoading] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [reverting, setReverting] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ tone: "success" | "error"; text: string } | null>(null);

  const previewRows = React.useMemo(() => {
    return rawRows.map((raw, index) => {
      const row = mapRow(raw);
      for (const [field, sourceHeader] of Object.entries(mapping)) {
        if (sourceHeader) {
          const sourceKey = Object.keys(raw).find(
            (key) => normalizeHeader(key) === normalizeHeader(sourceHeader)
          );
          if (sourceKey) row[field] = raw[sourceKey];
        }
      }
      const code = String(row.code ?? "").trim();
      return {
        rowNumber: index + 2,
        code,
        description: String(row.description ?? "").trim(),
        stock_unit: String(row.stock_unit ?? "").trim(),
        min_stock: String(row.min_stock ?? "").trim(),
        max_stock: String(row.max_stock ?? "").trim(),
        active: normalizeActive(row.active),
      };
    });
  }, [rawRows, mapping]);

  const duplicateCodes = React.useMemo(() => {
    const seen = new Set<string>();
    return new Set(
      previewRows
        .map((row) => row.code)
        .filter((code) => {
          if (!code) return false;
          if (seen.has(code)) return true;
          seen.add(code);
          return false;
        })
    );
  }, [previewRows]);

  const invalidRows = previewRows.filter(
    (row) => !row.code || (!row.description && row.stock_unit === "")
  );

  const loadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setNotice(null);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("El archivo supera los 10 MB.");
      const rows = await parseWorkbook(file);
      if (!rows.length) throw new Error("El archivo no contiene filas de datos.");
      setRawRows(rows.slice(0, 10000));
      setFileName(file.name);
      setMapping({});
      setNotice({
        tone: "success",
        text: `${rows.length} filas detectadas en ${file.name}. Revisá la vista previa antes de aplicar.`,
      });
    } catch (error) {
      setRawRows([]);
      setFileName("");
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "No se pudo leer el archivo.",
      });
    } finally {
      setLoading(false);
    }
  };

  const applyImport = async () => {
    if (!rawRows.length) return;
    setApplying(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const mappedRows = previewRows.map((row) => {
        const raw = mapRow(rawRows[row.rowNumber - 2] ?? {});
        for (const [field, sourceHeader] of Object.entries(mapping)) {
          if (sourceHeader) {
            const sourceKey = Object.keys(rawRows[row.rowNumber - 2] ?? {}).find(
              (key) => normalizeHeader(key) === normalizeHeader(sourceHeader)
            );
            if (sourceKey) {
              raw[field] =
                (rawRows[row.rowNumber - 2] as RawRow)[sourceKey];
            }
          }
        }
        return {
          row_number: row.rowNumber,
          code: row.code,
          description: raw.description,
          stock_unit: raw.stock_unit,
          min_stock: raw.min_stock,
          max_stock: raw.max_stock,
          lead_time_days: raw.lead_time_days,
          notes: raw.notes,
          active: raw.active,
          category_code: raw.category_code,
          supplier_code: raw.supplier_code,
          location_code: raw.location_code,
        };
      });
      const { data, error } = await supabase.rpc("rpc_apply_materials_import", {
        p_file_name: fileName,
        p_rows: mappedRows,
        p_column_mapping: mapping,
      });
      if (error) throw error;
      setNotice({
        tone: "success",
        text: `Importación aplicada: ${data.created ?? 0} altas, ${data.updated ?? 0} actualizaciones, ${data.invalid ?? 0} inválidas y ${data.duplicates ?? 0} duplicadas.`,
      });
      window.location.reload();
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error ? error.message : "No se pudo aplicar la importación.",
      });
    } finally {
      setApplying(false);
    }
  };

  const revert = async (batch: BatchRow) => {
    if (!window.confirm(`¿Revertir la importación ${batch.file_name}?`)) return;
    setReverting(batch.id);
    setNotice(null);
    try {
      const supabase = createClient();
      const reason = window.prompt("Motivo de la reversión (opcional)") ?? "";
      const { data, error } = await supabase.rpc("rpc_revert_materials_import", {
        p_batch_id: batch.id,
        p_reason: reason,
      });
      if (error) throw error;
      setBatches((current) =>
        current.map((item) =>
          item.id === batch.id
            ? { ...item, status: data.status, reverted_at: new Date().toISOString() }
            : item
        )
      );
      setNotice({
        tone: "success",
        text: `Reversión completada: ${data.reverted ?? 0} cambios revertidos y ${data.conflicts ?? 0} conflictos detectados.`,
      });
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error ? error.message : "No se pudo revertir la importación.",
      });
    } finally {
      setReverting(null);
    }
  };

  const headers = rawRows.length
    ? Array.from(
        new Set(rawRows.flatMap((row) => Object.keys(row).map(normalizeHeader)))
      )
    : [];

  return (
    <div className="space-y-6">
      <header>
        <p className="mb-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1C9B68]">
          Datos y control
        </p>
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">
          Importar materiales
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Importación acumulativa por código. Las celdas vacías conservan los valores existentes.
        </p>
      </header>

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
            notice.tone === "error"
              ? "border-[#f1c5c2] bg-white text-[#923b36]"
              : "border-[#b7d8c5] bg-white text-[#1f5a3b]"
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
          <h2 className="font-semibold">1. Seleccionar archivo</h2>
        </div>
        <label className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#eef3f0] text-[#1C9B68]">
            <FileSpreadsheet className="h-5 w-5" />
          </span>
          <span className="min-w-[220px] flex-1">
            <span className="block text-sm font-medium">
              {fileName || "Elegir XLSX o CSV"}
            </span>
            <span className="text-xs text-muted-foreground">
              Máximo 10 MB y 10.000 filas
            </span>
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="sr-only"
            onChange={loadFile}
            disabled={loading || !canWrite}
          />
          <Button type="button" variant="outline" disabled={loading || !canWrite}>
            <Download className="h-4 w-4" />
            Examinar
          </Button>
        </label>
      </section>

      {rawRows.length > 0 && (
        <>
          <section className="rounded-xl border border-border bg-white">
            <div className="border-b border-border p-4">
              <h2 className="font-semibold">2. Confirmar columnas</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Las columnas conocidas se reconocen automáticamente. El resto puede asignarse manualmente.
              </p>
            </div>
            <div className="grid gap-3 p-4 md:grid-cols-3">
              {Object.keys(fieldAliases).map((field) => (
                <label key={field} className="space-y-1 text-xs font-medium">
                  <span>{field}</span>
                  <select
                    value={mapping[field] ?? ""}
                    onChange={(event) =>
                      setMapping((current) => ({
                        ...current,
                        [field]: event.target.value,
                      }))
                    }
                    className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="">Sin asignar</option>
                    {headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-border bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div>
                <h2 className="font-semibold">3. Vista previa</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {duplicateCodes.size} códigos duplicados · {invalidRows.length} filas inválidas
                </p>
              </div>
              <Button
                onClick={applyImport}
                disabled={
                  !canWrite ||
                  applying ||
                  invalidRows.length > 0 ||
                  duplicateCodes.size > 0
                }
              >
                {applying ? "Aplicando..." : "Aplicar importación"}
              </Button>
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="sticky top-0 bg-[#f7f9f8] text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Fila</th>
                    <th className="px-4 py-3">Código</th>
                    <th className="px-4 py-3">Descripción</th>
                    <th className="px-4 py-3">Unidad</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {previewRows.map((row) => {
                    const invalid = !row.code || (!row.description && !row.stock_unit);
                    const duplicate = duplicateCodes.has(row.code);
                    return (
                      <tr key={row.rowNumber} className={invalid || duplicate ? "bg-[#fff8f7]" : ""}>
                        <td className="px-4 py-2 text-xs text-muted-foreground">{row.rowNumber}</td>
                        <td className="px-4 py-2 font-mono text-xs">{row.code || "—"}</td>
                        <td className="px-4 py-2">{row.description || "—"}</td>
                        <td className="px-4 py-2">{row.stock_unit || "—"}</td>
                        <td className="px-4 py-2 text-xs">
                          {invalid
                            ? "Inválida"
                            : duplicate
                              ? "Código duplicado"
                              : "Lista para aplicar"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-white">
        <div className="border-b border-border p-4">
          <h2 className="font-semibold">Historial de importaciones</h2>
        </div>
        {batches.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Todavía no hay importaciones registradas.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {batches.map((batch) => (
              <div key={batch.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-[220px] flex-1">
                  <p className="text-sm font-medium">{batch.file_name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {batch.total_rows} filas · {batch.created_count} altas · {batch.updated_count} cambios · {batch.error_count} errores
                  </p>
                </div>
                <span className="rounded-full border border-[#d6e2da] px-2 py-0.5 text-xs">
                  {batch.status.replaceAll("_", " ")}
                </span>
                {canWrite && batch.status !== "revertida" && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={reverting === batch.id}
                    onClick={() => revert(batch)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {reverting === batch.id ? "Revirtiendo..." : "Revertir"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
