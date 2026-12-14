import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawCode = (searchParams.get("code") ?? "").trim();

  if (!rawCode) {
    return NextResponse.json(
      { kind: "error", message: "Ingresá o escaneá un código." },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      kind: "unconfigured",
      code: rawCode,
      message: "Supabase no está configurado todavía.",
    });
  }

  try {
    const supabase = await createClient();

    // 1. Buscar en maestro de materiales (código, código de barras o QR)
    const { data: matDirect, error: matErr } = await supabase
      .from("materials")
      .select(
        "id, code, description, stock_unit, brand, manufacturer, min_stock, max_stock, barcode, qr_code, active, default_location:locations(code, name), default_supplier:suppliers(name)"
      )
      .or(`code.eq.${rawCode},barcode.eq.${rawCode},qr_code.eq.${rawCode}`)
      .limit(1)
      .maybeSingle();

    if (matErr) {
      if (matErr.code === "PGRST205" || matErr.message.includes("schema cache")) {
        return NextResponse.json({
          kind: "schema_pending",
          code: rawCode,
          message:
            "El esquema v2 aún no fue ejecutado en Supabase. Ejecutá 0001_initial_schema.sql en el SQL Editor.",
        });
      }
      return NextResponse.json(
        { kind: "error", message: matErr.message },
        { status: 500 }
      );
    }

    let matchedMaterial = matDirect;
    let matchedBy =
      matDirect?.code === rawCode
        ? "code"
        : matDirect?.barcode === rawCode
          ? "barcode"
          : "qr_code";

    // 2. Buscar en códigos alternativos
    if (!matchedMaterial) {
      const { data: altMatch } = await supabase
        .from("material_alt_codes")
        .select(
          "alt_code, code_type, material:materials(id, code, description, stock_unit, brand, manufacturer, min_stock, max_stock, barcode, qr_code, active, default_location:locations(code, name), default_supplier:suppliers(name))"
        )
        .eq("alt_code", rawCode)
        .limit(1)
        .maybeSingle();

      if (altMatch && altMatch.material) {
        const m = Array.isArray(altMatch.material)
          ? altMatch.material[0]
          : altMatch.material;
        matchedMaterial = m as typeof matDirect;
        matchedBy = `alt_code (${altMatch.code_type})`;
      }
    }

    if (matchedMaterial) {
      const { data: summary } = await supabase
        .from("v_material_stock_summary")
        .select(
          "physical_stock, available_stock, reserved_stock, quarantine_stock, rejected_stock, incoming_stock"
        )
        .eq("material_id", matchedMaterial.id)
        .maybeSingle();

      const defLoc = Array.isArray(matchedMaterial.default_location)
        ? matchedMaterial.default_location[0]
        : matchedMaterial.default_location;
      const defSup = Array.isArray(matchedMaterial.default_supplier)
        ? matchedMaterial.default_supplier[0]
        : matchedMaterial.default_supplier;

      return NextResponse.json({
        kind: "material",
        matchedBy,
        material: {
          id: matchedMaterial.id,
          code: matchedMaterial.code,
          description: matchedMaterial.description,
          unit: matchedMaterial.stock_unit,
          brand: matchedMaterial.brand,
          manufacturer: matchedMaterial.manufacturer,
          stock: Number(summary?.available_stock ?? 0),
          physical_stock: Number(summary?.physical_stock ?? 0),
          quarantine_stock: Number(summary?.quarantine_stock ?? 0),
          min_stock: Number(matchedMaterial.min_stock ?? 0),
          max_stock: Number(matchedMaterial.max_stock ?? 0),
          location_label: defLoc ? `${defLoc.code} · ${defLoc.name}` : null,
          supplier_label: defSup?.name ?? null,
          active: matchedMaterial.active,
        },
      });
    }

    // 3. Buscar en ubicaciones físicas
    const { data: locMatch } = await supabase
      .from("locations")
      .select(
        "id, code, name, sector, panol, row_code, column_code, level_code, position_code, location_type, max_capacity, capacity_unit, warehouse:warehouses(code, name)"
      )
      .or(`code.eq.${rawCode},barcode.eq.${rawCode},qr_code.eq.${rawCode}`)
      .limit(1)
      .maybeSingle();

    if (locMatch) {
      const { data: locItems } = await supabase
        .from("v_inventory_by_location")
        .select("material_id, material_code, material_description, stock_unit, quantity, lot_number, stock_status")
        .eq("location_id", locMatch.id)
        .limit(50);

      return NextResponse.json({
        kind: "location",
        location: locMatch,
        items: (locItems ?? []).map((row) => ({
          quantity: Number(row.quantity),
          material: {
            id: row.material_id,
            code: row.material_code,
            description:
              row.lot_number
                ? `${row.material_description} · Lote ${row.lot_number}`
                : row.material_description,
            unit: row.stock_unit,
          },
        })),
      });
    }

    return NextResponse.json({
      kind: "not_found",
      code: rawCode,
      message: `No se encontró ningún material ni ubicación con el código "${rawCode}".`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        kind: "error",
        message: err instanceof Error ? err.message : "Error al consultar el código.",
      },
      { status: 500 }
    );
  }
}
