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
        "id, code, description, unit, brand, manufacturer, stock, min_stock, max_stock, location_label, supplier_label, barcode, qr_code, active"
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
            "La tabla public.materials aún no existe en Supabase. Ejecutá 0001_initial_schema.sql en el SQL Editor.",
        });
      }
      return NextResponse.json(
        { kind: "error", message: matErr.message },
        { status: 500 }
      );
    }

    if (matDirect) {
      return NextResponse.json({
        kind: "material",
        matchedBy:
          matDirect.code === rawCode
            ? "code"
            : matDirect.barcode === rawCode
              ? "barcode"
              : "qr_code",
        material: matDirect,
      });
    }

    // 2. Buscar en códigos alternativos
    const { data: altMatch } = await supabase
      .from("material_alt_codes")
      .select(
        "alt_code, code_type, material:materials(id, code, description, unit, brand, manufacturer, stock, min_stock, max_stock, location_label, supplier_label, barcode, qr_code, active)"
      )
      .eq("alt_code", rawCode)
      .limit(1)
      .maybeSingle();

    if (altMatch && altMatch.material) {
      return NextResponse.json({
        kind: "material",
        matchedBy: `alt_code (${altMatch.code_type})`,
        material: altMatch.material,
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
        .from("material_locations")
        .select("quantity, material:materials(id, code, description, unit)")
        .eq("location_id", locMatch.id)
        .gt("quantity", 0)
        .limit(50);

      return NextResponse.json({
        kind: "location",
        location: locMatch,
        items: locItems ?? [],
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
