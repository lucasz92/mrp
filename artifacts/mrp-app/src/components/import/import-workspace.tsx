"use client";

import * as React from "react";
import { AlertCircle, Check, Download, FileSpreadsheet, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { validateXlsxArchive } from "@/lib/imports/xlsx-archive";
import { createClient } from "@/lib/supabase/client";

type RawRow = Record<string, unknown>;
type PreviewRow = RawRow & {
  rowNumber: number;
  issues: string[];
};
type ImportIssue = {
  row_number: number;
  action: string;
  message: string;
};
type ImportOutcome = {
  mode: "simulation" | "applied";
  fileName: string;
  rows: PreviewRow[];
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  invalid: number;
  duplicates: number;
  issues: ImportIssue[];
  issuesTruncated: boolean;
};
type ImportKind = "materials" | "minmax" | "workstations" | "bom";
type ImportField = {
  key: string;
  label: string;
  aliases: string[];
  required?: boolean;
};
type BatchRow = {
  id: string;
  file_name: string;
  import_kind?: string;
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

const IMPORT_OPTIONS: { value: ImportKind; label: string; description: string }[] = [
  { value: "materials", label: "Materiales", description: "Maestro, unidad, mínimos y máximos." },
  { value: "minmax", label: "Mínimos y máximos", description: "Actualizar parámetros de materiales existentes; códigos desconocidos se omiten." },
  { value: "workstations", label: "Puestos de trabajo", description: "Códigos, nombres y sectores de planta." },
  { value: "bom", label: "Estructuras (BOM)", description: "Componentes por máquina o producto padre, versión y puesto." },
];

const IMPORT_FIELDS: Record<ImportKind, ImportField[]> = {
  materials: [
    { key: "code", label: "Código del material", aliases: ["code", "codigo", "código", "cod", "cod_articulo", "codigo_articulo", "sku", "item_code", "material_code", "codigo_material", "codigo_de_material"], required: true },
    { key: "description", label: "Descripción", aliases: ["description", "descripcion", "descripción", "material", "nombre"], required: true },
    { key: "stock_unit", label: "Unidad de stock", aliases: ["stock_unit", "unit", "unidad", "unidad_stock", "unidad_medida", "unidad_de_medida", "um"], required: true },
    { key: "min_stock", label: "Stock mínimo", aliases: ["min_stock", "stock_min", "minimo", "mínimo", "min", "punto_pedido", "reorden"] },
    { key: "max_stock", label: "Stock máximo", aliases: ["max_stock", "stock_max", "maximo", "máximo", "max"] },
    { key: "lead_time_days", label: "Plazo (días)", aliases: ["lead_time_days", "lead_time", "plazo_dias", "plazo"] },
    { key: "notes", label: "Notas", aliases: ["notes", "observaciones", "observacion", "observación"] },
    { key: "active", label: "Activo", aliases: ["active", "activo", "estado"] },
  ],
  minmax: [
    { key: "code", label: "Código del material", aliases: ["code", "codigo", "código", "cod", "cod_articulo", "codigo_articulo", "sku", "item_code", "material_code", "codigo_material", "codigo_de_material"], required: true },
    { key: "min_stock", label: "Stock mínimo", aliases: ["min_stock", "stock_min", "minimo", "mínimo", "min", "punto_pedido", "reorden"], required: true },
    { key: "max_stock", label: "Stock máximo", aliases: ["max_stock", "stock_max", "maximo", "máximo", "max"], required: true },
    { key: "description", label: "Descripción (para altas)", aliases: ["description", "descripcion", "descripción", "material", "nombre"] },
    { key: "stock_unit", label: "Unidad de stock (para altas)", aliases: ["stock_unit", "unit", "unidad", "unidad_stock", "unidad_medida", "unidad_de_medida", "um"] },
  ],
  workstations: [
    { key: "code", label: "Código del puesto", aliases: ["code", "codigo", "código", "cod", "workstation_code", "puesto_code", "codigo_puesto"], required: true },
    { key: "name", label: "Nombre del puesto", aliases: ["name", "nombre", "puesto", "workstation", "workstation_name"], required: true },
    { key: "sector", label: "Sector", aliases: ["sector", "area", "área", "departamento"] },
    { key: "description", label: "Descripción", aliases: ["description", "descripcion", "descripción", "detalle"] },
    { key: "active", label: "Activo", aliases: ["active", "activo", "estado"] },
  ],
  bom: [
    { key: "machine_code", label: "Código de máquina (elegir máquina o producto)", aliases: ["machine_code", "codigo_maquina", "máquina", "maquina", "machine"] },
    { key: "assembly_code", label: "Código de producto padre (elegir máquina o producto)", aliases: ["assembly_code", "codigo_padre", "producto_padre", "codigo_producto", "producto_final", "ensamble", "producto"] },
    { key: "version_code", label: "Versión", aliases: ["version_code", "version", "versión", "revision", "revisión"] },
    { key: "component_code", label: "Código del componente", aliases: ["component_code", "codigo_componente", "componente", "material_code", "codigo_material"], required: true },
    { key: "workstation_code", label: "Código del puesto (opcional)", aliases: ["workstation_code", "codigo_puesto", "puesto", "workstation"] },
    { key: "quantity", label: "Cantidad", aliases: ["quantity", "cantidad", "cant", "cant_material", "qty", "consumo"], required: true },
    { key: "consumption_unit", label: "Unidad de consumo", aliases: ["consumption_unit", "unidad_consumo", "unidad", "unit"] },
    { key: "conversion_to_stock", label: "Conversión a unidad de stock", aliases: ["conversion_to_stock", "conversion", "factor_conversion", "factor"] },
    { key: "effective_from", label: "Vigente desde", aliases: ["effective_from", "vigente_desde", "fecha_vigencia"] },
    { key: "notes", label: "Notas", aliases: ["notes", "observaciones", "observacion", "observación"] },
  ],
};

const IMPORT_LABELS: Record<ImportKind, string> = {
  materials: "Materiales",
  minmax: "Mínimos y máximos",
  workstations: "Puestos",
  bom: "Estructuras",
};

const PREVIEW_PAGE_SIZE = 100;

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function parseDelimited(text: string): RawRow[] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiters = [",", ";", "\t", "|"];
  const delimiter = delimiters
    .map((candidate) => {
      let quoted = false;
      let count = 0;
      for (let index = 0; index < firstLine.length; index += 1) {
        if (firstLine[index] === '"' && firstLine[index + 1] === '"') index += 1;
        else if (firstLine[index] === '"') quoted = !quoted;
        else if (firstLine[index] === candidate && !quoted) count += 1;
      }
      return { candidate, count };
    })
    .sort((left, right) => right.count - left.count)[0];
  if (!delimiter || delimiter.count === 0) {
    throw new Error("No se detectó separador de columnas. Revisá que el archivo tenga encabezados.");
  }

  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"' && quoted && source[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === delimiter.candidate && !quoted) {
      record.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      record.push(cell);
      if (record.some((value) => value.trim())) records.push(record);
      record = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("El CSV tiene una comilla sin cerrar.");
  record.push(cell);
  if (record.some((value) => value.trim())) records.push(record);
  if (records.length < 2) return [];

  const headers: string[] = [];
  const seen = new Map<string, number>();
  for (const [index, rawHeader] of records[0].entries()) {
    const header = rawHeader.trim() || `Columna ${index + 1}`;
    const normalized = normalizeHeader(header);
    const count = (seen.get(normalized) ?? 0) + 1;
    seen.set(normalized, count);
    headers.push(count === 1 ? header : `${header} (${count})`);
  }
  return records.slice(1).map((cells) =>
    Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]))
  );
}

async function parseWorkbook(file: File): Promise<RawRow[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    return parseDelimited(await file.text());
  }
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    throw new Error("Formato no compatible. Guardá el archivo como XLSX o CSV.");
  }
  const workbookData = await file.arrayBuffer();
  const bytes = new Uint8Array(workbookData);
  validateXlsxArchive(bytes);
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(workbookData);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];
  const headers = (worksheet.getRow(1).values as unknown[]).slice(1).map((value, index) =>
    String(value ?? "").trim() || `Columna ${index + 1}`
  );
  const rows: RawRow[] = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = (row.values as unknown[]).slice(1);
    const parsed = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
    if (Object.values(parsed).some((value) => String(value ?? "").trim())) rows.push(parsed);
  });
  return rows;
}

function autoMap(headers: string[], fields: ImportField[]) {
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();
  for (const field of fields) {
    const aliases = [...field.aliases, field.key].map(normalizeHeader);
    const candidates = headers
      .filter((header) => !usedHeaders.has(header))
      .map((header) => {
        const normalized = normalizeHeader(header.replace(/\s\(\d+\)$/, ""));
        let score = aliases.includes(normalized) ? 1 : 0;
        if (!score) {
          score = aliases.some((alias) =>
            alias.length >= 4 &&
            (normalized.startsWith(`${alias}_`) || normalized.endsWith(`_${alias}`) ||
              normalized.includes(`_${alias}_`))
          ) ? 0.85 : 0;
        }
        return { header, score };
      })
      .sort((left, right) => right.score - left.score);
    if (candidates[0]?.score) {
      mapping[field.key] = candidates[0].header;
      usedHeaders.add(candidates[0].header);
    }
  }
  return mapping;
}

function readMappedRow(raw: RawRow, fields: ImportField[], mapping: Record<string, string>) {
  const mapped: RawRow = {};
  for (const field of fields) {
    const header = mapping[field.key];
    if (header && Object.prototype.hasOwnProperty.call(raw, header)) {
      const value = raw[header];
      if (field.key === "effective_from" && value instanceof Date && !Number.isNaN(value.getTime())) {
        mapped[field.key] = value.toISOString().slice(0, 10);
      } else {
        mapped[field.key] = ["min_stock", "max_stock", "lead_time_days", "quantity", "conversion_to_stock"].includes(field.key)
          ? normalizeNumericValue(value)
          : value;
      }
    }
  }
  return mapped;
}

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(fileName: string, rows: unknown[][]) {
  const content = `\ufeff${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toImportRows(rows: PreviewRow[]) {
  return rows.map(({ rowNumber, issues: _issues, ...row }) => ({
    ...row,
    row_number: rowNumber,
  }));
}

function normalizeBoolean(value: unknown) {
  if (value === null || value === undefined || String(value).trim() === "") return "";
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "si", "sí", "activo", "activa", "yes", "y"].includes(normalized)) return "true";
  if (["false", "0", "no", "inactivo", "inactiva", "inactive", "n"].includes(normalized)) return "false";
  return String(value);
}

function parseNumber(value: unknown) {
  let normalized = String(value ?? "").trim().replace(/\s/g, "");
  if (!normalized) return null;
  if (normalized.includes(",") && normalized.includes(".")) {
    normalized = normalized.lastIndexOf(",") > normalized.lastIndexOf(".")
      ? normalized.replace(/\./g, "").replace(",", ".")
      : normalized.replace(/,/g, "");
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function normalizeNumericValue(value: unknown) {
  if (typeof value === "number" || String(value ?? "").trim() === "") return value;
  const parsed = parseNumber(value);
  return parsed === null || Number.isNaN(parsed) ? value : String(parsed);
}

function rowIssues(kind: ImportKind, row: RawRow) {
  const issues: string[] = [];
  if (kind === "materials") {
    if (!String(row.code ?? "").trim()) issues.push("Falta código");
    if (!String(row.description ?? "").trim()) issues.push("Falta descripción");
    if (!String(row.stock_unit ?? "").trim()) issues.push("Falta unidad");
  } else if (kind === "minmax") {
    if (!String(row.code ?? "").trim()) issues.push("Falta código");
    if (String(row.min_stock ?? "").trim() === "" && String(row.max_stock ?? "").trim() === "") issues.push("Falta mínimo y máximo");
  } else if (kind === "workstations") {
    if (!String(row.code ?? "").trim()) issues.push("Falta código");
    if (!String(row.name ?? "").trim()) issues.push("Falta nombre");
  } else {
    const hasMachine = Boolean(String(row.machine_code ?? "").trim());
    const hasAssembly = Boolean(String(row.assembly_code ?? "").trim());
    if (hasMachine === hasAssembly) issues.push("Elegí máquina o producto padre");
    if (!String(row.component_code ?? "").trim()) issues.push("Falta componente");
    const quantity = parseNumber(row.quantity);
    if (quantity === null || Number.isNaN(quantity) || quantity <= 0) issues.push("Cantidad inválida");
    const conversion = parseNumber(row.conversion_to_stock);
    if (conversion !== null && (Number.isNaN(conversion) || conversion <= 0)) issues.push("Conversión inválida");
    const effectiveDate = String(row.effective_from ?? "").trim();
    if (effectiveDate) {
      const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)
        ? new Date(`${effectiveDate}T00:00:00.000Z`)
        : null;
      if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== effectiveDate) {
        issues.push("Fecha inválida (usar AAAA-MM-DD)");
      }
    }
  }
  if (kind === "materials" || kind === "minmax") {
    const min = parseNumber(row.min_stock);
    const max = parseNumber(row.max_stock);
    if (min !== null && (Number.isNaN(min) || min < 0)) issues.push("Mínimo inválido");
    if (max !== null && (Number.isNaN(max) || max < 0)) issues.push("Máximo inválido");
    if (min !== null && max !== null && !Number.isNaN(min) && !Number.isNaN(max) && max > 0 && max < min) {
      issues.push("Máximo menor que mínimo");
    }
    const leadTime = parseNumber(row.lead_time_days);
    if (leadTime !== null && (Number.isNaN(leadTime) || leadTime < 0 || !Number.isInteger(leadTime))) issues.push("Plazo inválido");
  }
  if ("active" in row && row.active !== "" && row.active !== "true" && row.active !== "false") {
    issues.push("Estado activo/inactivo no reconocido");
  }
  return issues;
}

export function ImportWorkspace({
  canWrite,
  initialBatches,
}: {
  canWrite: boolean;
  initialBatches: BatchRow[];
}) {
  const [kind, setKind] = React.useState<ImportKind>("materials");
  const [rawRows, setRawRows] = React.useState<RawRow[]>([]);
  const [fileName, setFileName] = React.useState("");
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [updateExisting, setUpdateExisting] = React.useState(false);
  const [batches, setBatches] = React.useState(initialBatches);
  const [loading, setLoading] = React.useState(false);
  const [operation, setOperation] = React.useState<"simulation" | "apply" | null>(null);
  const applying = operation !== null;
  const [reverting, setReverting] = React.useState<string | null>(null);
  const [outcome, setOutcome] = React.useState<ImportOutcome | null>(null);
  const [notice, setNotice] = React.useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [previewPage, setPreviewPage] = React.useState(0);
  const fields = IMPORT_FIELDS[kind];
  const headers = rawRows.length ? Object.keys(rawRows[0]) : [];

  const previewRows = React.useMemo<PreviewRow[]>(() =>
    rawRows.map((raw, index) => {
      const row = readMappedRow(raw, fields, mapping);
      if ("active" in row) row.active = normalizeBoolean(row.active);
      return { rowNumber: index + 2, ...row, issues: rowIssues(kind, row) };
    }), [rawRows, fields, mapping, kind]);

  const duplicateRows = React.useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<number>();
    for (const row of previewRows) {
      const key = kind === "bom"
        ? [row.machine_code || row.assembly_code, row.version_code || "v1", row.workstation_code, row.component_code].join("|").toLowerCase()
        : String(row.code ?? "").trim().toLowerCase();
      if (!key || key === "|||") continue;
      if (seen.has(key)) duplicates.add(row.rowNumber);
      seen.add(key);
    }
    return duplicates;
  }, [previewRows, kind]);

  const invalidRows = React.useMemo(
    () => previewRows.filter((row) => row.issues.length || duplicateRows.has(row.rowNumber)),
    [previewRows, duplicateRows]
  );
  const previewPageCount = Math.max(1, Math.ceil(previewRows.length / PREVIEW_PAGE_SIZE));
  const visiblePreviewRows = previewRows.slice(
    previewPage * PREVIEW_PAGE_SIZE,
    (previewPage + 1) * PREVIEW_PAGE_SIZE
  );

  React.useEffect(() => {
    setMapping({});
    setRawRows([]);
    setFileName("");
    setUpdateExisting(false);
    setNotice(null);
    setPreviewPage(0);
  }, [kind]);

  const loadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setOutcome(null);
    setNotice(null);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("El archivo supera los 10 MB.");
      const rows = await parseWorkbook(file);
      if (!rows.length) throw new Error("El archivo no contiene filas de datos.");
      if (rows.length > 10000) throw new Error("El archivo supera el máximo de 10.000 filas.");
      const fileHeaders = Object.keys(rows[0]);
      setRawRows(rows);
      setPreviewPage(0);
      setFileName(file.name);
      setMapping(autoMap(fileHeaders, fields));
      setNotice({
        tone: "success",
        text: `${rows.length} filas detectadas. Confirmá las columnas antes de aplicar.`,
      });
    } catch (error) {
      setRawRows([]);
      setFileName("");
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "No se pudo leer el archivo.",
      });
    } finally {
      event.target.value = "";
      setLoading(false);
    }
  };

  const simulateImport = async () => {
    if (!rawRows.length) return;
    setOperation("simulation");
    setNotice(null);
    try {
      const rows = toImportRows(previewRows);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("rpc_preview_import", {
        p_import_kind: kind,
        p_file_name: fileName,
        p_rows: rows,
        p_column_mapping: mapping,
        p_update_existing: updateExisting,
      });
      if (error) throw error;
      const result: ImportOutcome = {
        mode: "simulation",
        fileName,
        rows: previewRows,
        created: data.created ?? 0,
        updated: data.updated ?? 0,
        unchanged: data.unchanged ?? 0,
        skipped: data.skipped ?? 0,
        invalid: data.invalid ?? 0,
        duplicates: data.duplicates ?? 0,
        issues: data.issues ?? [],
        issuesTruncated: Boolean(data.issues_truncated) || (data.issues?.length ?? 0) >= 100,
      };
      setOutcome(result);
      setNotice({
        tone: result.invalid ? "error" : "success",
        text: `Simulación completada sin guardar cambios: ${result.created} altas, ${result.updated} actualizaciones, ${result.skipped} omitidas, ${result.invalid} inválidas y ${result.duplicates} duplicadas.`,
      });
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "No se pudo simular la importación.",
      });
    } finally {
      setOperation(null);
    }
  };

  const downloadImportTemplate = () => {
    downloadCsv(
      `plantilla-${kind}.csv`,
      [[...fields.map((field) => field.key)]]
    );
  };

  const downloadOutcomeReport = () => {
    if (!outcome) return;
    const issuesByRow = new Map<number, ImportIssue>();
    for (const issue of outcome.issues) {
      if (!issuesByRow.has(issue.row_number)) issuesByRow.set(issue.row_number, issue);
    }
    const reportRows = outcome.rows
      .filter((row) => row.issues.length || duplicateRows.has(row.rowNumber) || issuesByRow.has(row.rowNumber))
      .map((row) => {
        const serverIssue = issuesByRow.get(row.rowNumber);
        const localIssues = [
          ...row.issues,
          ...(duplicateRows.has(row.rowNumber) ? ["Duplicada en el archivo"] : []),
        ];
        return [
          row.rowNumber,
          serverIssue?.action ?? (duplicateRows.has(row.rowNumber) ? "duplicate" : "error"),
          [...new Set([...localIssues, ...(serverIssue ? [serverIssue.message] : [])])].join("; "),
          ...fields.map((field) => row[field.key] ?? ""),
        ];
      });
    downloadCsv(
      `reporte-${outcome.mode === "simulation" ? "simulacion" : "importacion"}-${kind}.csv`,
      [["fila", "resultado", "detalle", ...fields.map((field) => field.key)], ...reportRows]
    );
  };

  const applyImport = async () => {
    if (!rawRows.length || invalidRows.length) return;
    setOperation("apply");
    setNotice(null);
    try {
      const rows = toImportRows(previewRows);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("rpc_apply_import", {
        p_import_kind: kind,
        p_file_name: fileName,
        p_rows: rows,
        p_column_mapping: mapping,
        p_update_existing: updateExisting,
      });
      if (error) throw error;
      setOutcome({
        mode: "applied",
        fileName,
        rows: previewRows,
        created: data.created ?? 0,
        updated: data.updated ?? 0,
        unchanged: data.unchanged ?? 0,
        skipped: data.skipped ?? 0,
        invalid: data.invalid ?? 0,
        duplicates: data.duplicates ?? 0,
        issues: data.issues ?? [],
        issuesTruncated: Boolean(data.issues_truncated) || (data.issues?.length ?? 0) >= 100,
      });
      setBatches((current) => [{
        id: data.batch_id,
        file_name: fileName,
        import_kind: kind,
        status: "aplicada",
        total_rows: rows.length,
        created_count: data.created ?? 0,
        updated_count: data.updated ?? 0,
        unchanged_count: data.unchanged ?? 0,
        skipped_count: (data.skipped ?? 0) + (data.duplicates ?? 0) + (data.invalid ?? 0),
        error_count: data.invalid ?? 0,
        created_at: new Date().toISOString(),
        reverted_at: null,
      }, ...current]);
      setNotice({
        tone: data.invalid ? "error" : "success",
        text: [
          `Importación aplicada: ${data.created ?? 0} altas, ${data.updated ?? 0} actualizaciones, ${data.skipped ?? 0} omitidas, ${data.invalid ?? 0} inválidas y ${data.duplicates ?? 0} duplicadas.`,
          ...(data.issues ?? []).slice(0, 3).map(
            (issue: { row_number: number; message: string }) =>
              `Fila ${issue.row_number}: ${issue.message}`
          ),
        ].join(" "),
      });
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "No se pudo aplicar la importación.",
      });
    } finally {
      setOperation(null);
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
        text: error instanceof Error ? error.message : "No se pudo revertir la importación.",
      });
    } finally {
      setReverting(null);
    }
  };

  const keyField = kind === "bom" ? "component_code" : "code";
  const secondaryField = kind === "bom"
    ? "machine_code"
    : kind === "workstations"
      ? "sector"
      : kind === "minmax"
        ? "min_stock"
        : "description";

  return (
    <div className="space-y-6">
      <header>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.11em] text-muted-foreground">
          Datos y control
        </p>
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">Importar datos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Detectamos columnas automáticamente y podés corregir la asignación antes de guardar. Los códigos existentes se conservan salvo que autorices actualizarlos.
        </p>
      </header>

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
            notice.tone === "error"
              ? "border-[#f1c5c2] bg-white text-[#923b36]"
              : "border-[#b8d9bd] bg-brand-soft text-[#205b31]"
          }`}
        >
          {notice.tone === "error" ? <AlertCircle className="h-4 w-4" /> : <Check className="h-4 w-4" />}
          {notice.text}
        </div>
      )}

      <section className="rounded-xl border border-border bg-white">
        <div className="border-b border-border p-4">
          <h2 className="font-semibold">1. Elegir qué vas a importar</h2>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          {IMPORT_OPTIONS.map((option) => (
            <label key={option.value} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${
              kind === option.value ? "border-[#16875b] bg-[#f4faf6]" : "border-border"
            }`}>
              <input
                type="radio"
                name="import-kind"
                value={option.value}
                checked={kind === option.value}
                onChange={() => {
                  setOutcome(null);
                  setKind(option.value);
                }}
                disabled={loading || applying}
                className="mt-1 accent-[#16875b]"
              />
              <span>
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="text-xs text-muted-foreground">{option.description}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-white">
        <div className="border-b border-border p-4">
          <h2 className="font-semibold">2. Seleccionar archivo</h2>
        </div>
        <label className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-soft text-brand-strong">
            <FileSpreadsheet className="h-5 w-5" />
          </span>
          <span className="min-w-[220px] flex-1">
            <span className="block text-sm font-medium">{fileName || "Elegir XLSX o CSV"}</span>
            <span className="text-xs text-muted-foreground">Máximo 10 MB y 10.000 filas</span>
          </span>
          <input
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            onChange={loadFile}
            disabled={loading || !canWrite}
          />
          <Button type="button" variant="outline" disabled={loading || !canWrite}>
            <Download className="h-4 w-4" />
            {loading ? "Leyendo..." : "Examinar"}
          </Button>
        </label>
        <div className="border-t border-border px-4 py-3">
          <Button type="button" variant="outline" size="sm" onClick={downloadImportTemplate}>
            <Download className="h-4 w-4" />
            Descargar plantilla de {IMPORT_LABELS[kind].toLowerCase()}
          </Button>
        </div>
      </section>

      {rawRows.length > 0 && (
        <>
          <section className="rounded-xl border border-border bg-white">
            <div className="border-b border-border p-4">
              <h2 className="font-semibold">3. Confirmar columnas</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {IMPORT_LABELS[kind]}: las columnas reconocidas ya están asignadas. Corregí las que falten o no coincidan.
              </p>
            </div>
            <div className="grid gap-3 p-4 md:grid-cols-3">
              {fields.map((field) => (
                <label key={field.key} className="space-y-1 text-xs font-medium">
                  <span>{field.label}{field.required && " *"}</span>
                  <select
                    value={mapping[field.key] ?? ""}
                    onChange={(event) => {
                      setOutcome(null);
                      setMapping((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }));
                    }}
                    className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="">Sin asignar</option>
                    {headers.map((header) => {
                      const usedByAnotherField = Object.entries(mapping).some(
                        ([mappedField, mappedHeader]) => mappedField !== field.key && mappedHeader === header
                      );
                      return (
                        <option key={header} value={header} disabled={usedByAnotherField}>
                          {header}
                        </option>
                      );
                    })}
                  </select>
                </label>
              ))}
            </div>
            {(kind === "materials" || kind === "minmax" || kind === "workstations" || kind === "bom") && (
              <label className="flex items-start gap-2 border-t border-border p-4 text-sm">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(event) => {
                    setOutcome(null);
                    setUpdateExisting(event.target.checked);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[#16875b]"
                />
                <span>
                  <span className="block font-medium">
                    {kind === "bom"
                      ? "Permitir agregar componentes a estructuras existentes"
                      : "Permitir actualizar registros existentes"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {kind === "bom"
                      ? "Desmarcado: las versiones existentes se omiten; los componentes nunca se reemplazan."
                      : "Desmarcado: los códigos ya cargados se omiten sin cambiar sus datos."}
                  </span>
                </span>
              </label>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-border bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div>
                <h2 className="font-semibold">4. Revisar y aplicar</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {previewRows.length} filas · {invalidRows.length} filas para corregir · {duplicateRows.size} códigos/filas duplicadas
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={simulateImport}
                  disabled={!canWrite || applying}
                >
                  {operation === "simulation" ? "Simulando..." : "Simular sin guardar"}
                </Button>
                <Button onClick={applyImport} disabled={!canWrite || applying || invalidRows.length > 0 || outcome?.mode === "applied"}>
                  {operation === "apply" ? `Aplicando ${previewRows.length} filas…` : outcome?.mode === "applied" ? "Importación aplicada" : "Aplicar importación"}
                </Button>
                {operation && (
                  <p className="w-full text-xs text-muted-foreground sm:text-right" aria-live="polite">
                    {operation === "apply"
                      ? "Se procesa en una sola transacción. Esperá el resultado antes de reintentar."
                      : "La simulación valida todas las filas sin guardar cambios."}
                  </p>
                )}
              </div>
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="sticky top-0 bg-[#f7f9f8] text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Fila</th>
                    <th className="px-4 py-3">{kind === "bom" ? "Componente" : "Código"}</th>
                    <th className="px-4 py-3">
                      {kind === "bom" ? "Padre" : kind === "workstations" ? "Sector" : kind === "minmax" ? "Mínimo" : "Descripción"}
                    </th>
                    <th className="px-4 py-3">{kind === "bom" ? "Cantidad" : kind === "minmax" ? "Máximo" : "Unidad / estado"}</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visiblePreviewRows.map((row) => {
                    const duplicate = duplicateRows.has(row.rowNumber);
                    return (
                      <tr key={row.rowNumber} className={row.issues.length || duplicate ? "bg-[#fff8f7]" : ""}>
                        <td className="px-4 py-2 text-xs text-muted-foreground">{row.rowNumber}</td>
                        <td className="px-4 py-2 font-mono text-xs">{String(row[keyField] ?? "—")}</td>
                        <td className="px-4 py-2">{String(row[secondaryField] ?? row.assembly_code ?? "—")}</td>
                        <td className="px-4 py-2">
                          {kind === "bom"
                            ? String(row.quantity ?? "—")
                            : kind === "minmax"
                              ? String(row.max_stock ?? "—")
                              : String(row.stock_unit ?? row.active ?? "—")}
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {duplicate ? "Duplicada en archivo" : row.issues.length ? row.issues.join(" · ") : "Lista para aplicar"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
              <p className="text-xs text-muted-foreground" aria-live="polite">
                Filas {previewRows.length ? previewPage * PREVIEW_PAGE_SIZE + 1 : 0}–{Math.min((previewPage + 1) * PREVIEW_PAGE_SIZE, previewRows.length)} de {previewRows.length}
                <span className="ml-2">· Página {previewPage + 1} de {previewPageCount}</span>
                <span className="ml-2">· Se incluyen todas las filas al importar</span>
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewPage((page) => Math.max(0, page - 1))}
                  disabled={previewPage === 0}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewPage((page) => Math.min(previewPageCount - 1, page + 1))}
                  disabled={previewPage >= previewPageCount - 1}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </section>

          {outcome && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-4">
              <div>
                <h2 className="font-semibold">
                  {outcome.mode === "simulation" ? "Resultado de la simulación" : "Resultado de la importación"}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {outcome.created} altas · {outcome.updated} actualizaciones · {outcome.skipped} omitidas · {outcome.invalid} inválidas · {outcome.duplicates} duplicadas
                  {outcome.mode === "simulation" && " · Sin cambios guardados"}
                </p>
                {outcome.issuesTruncated && (
                  <p className="mt-1 text-xs text-[#923b36]">
                    El detalle de incidencias está limitado a las primeras 100 filas.
                  </p>
                )}
              </div>
              {(outcome.issues.length > 0 || outcome.rows.some((row) => row.issues.length) || outcome.issuesTruncated) && (
                <Button type="button" variant="outline" onClick={downloadOutcomeReport}>
                  <Download className="h-4 w-4" />
                  Descargar reporte de incidencias
                </Button>
              )}
            </section>
          )}
        </>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-white">
        <div className="border-b border-border p-4">
          <h2 className="font-semibold">Historial de importaciones</h2>
        </div>
        {batches.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Todavía no hay importaciones registradas.</p>
        ) : (
          <div className="divide-y divide-border">
            {batches.map((batch) => (
              <div key={batch.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-[220px] flex-1">
                  <p className="text-sm font-medium">{batch.file_name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {batch.import_kind ? `${IMPORT_LABELS[batch.import_kind as ImportKind] ?? batch.import_kind} · ` : ""}
                    {batch.total_rows} filas · {batch.created_count} altas · {batch.updated_count} cambios · {batch.error_count} errores
                  </p>
                </div>
                <span className="rounded-full border border-[#d6e2da] px-2 py-0.5 text-xs">
                  {batch.status.replaceAll("_", " ")}
                </span>
                {canWrite && (!batch.import_kind || batch.import_kind === "materials") && batch.status !== "revertida" && (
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
