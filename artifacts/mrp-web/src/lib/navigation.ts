export interface NavItem {
  id: string;
  href: string;
  label: string;
  shortLabel: string;
  group: string;
  groupIndex: number;
  icon:
    | "layout-dashboard"
    | "boxes"
    | "network"
    | "wrench"
    | "warehouse"
    | "arrow-left-right"
    | "shopping-cart"
    | "package-plus"
    | "factory"
    | "calculator"
    | "sliders-horizontal"
    | "file-spreadsheet"
    | "history";
  shortcut?: string;
  stage: number;
  description: string;
  plannedCapabilities: string[];
  tables: string[];
}

export interface NavGroup {
  index: number;
  code: string;
  label: string;
  items: NavItem[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    href: "/",
    label: "Dashboard",
    shortLabel: "Tablero",
    group: "Operación",
    groupIndex: 1,
    icon: "layout-dashboard",
    shortcut: "G D",
    stage: 1,
    description: "Resumen operativo en tiempo real de stock, órdenes abiertas, alertas y actividad.",
    plannedCapabilities: [
      "KPIs clicables conectados a PostgreSQL",
      "Panel de alertas operativas (Para atender hoy)",
      "Distribución de estados del maestro de materiales",
      "Actividad reciente y acceso rápido con Ctrl+K",
    ],
    tables: ["materials", "production_orders", "purchase_orders", "audit_logs"],
  },
  {
    id: "inventario",
    href: "/inventario",
    label: "Inventario y ubicaciones",
    shortLabel: "Inventario",
    group: "Operación",
    groupIndex: 1,
    icon: "warehouse",
    shortcut: "G S",
    stage: 2,
    description: "Existencias consolidadas, stock disponible por código y catálogo de ubicaciones físicas.",
    plannedCapabilities: [
      "Existencias actuales, reservadas por producción y disponibles",
      "Catálogo estructurado de depósito, zona, pasillo, estantería y posición",
      "Edición rápida de ubicación y ajuste de stock auditado",
      "Filtros por sin stock, bajo mínimo, faltante y sin ubicación",
    ],
    tables: ["materials", "locations", "material_locations"],
  },
  {
    id: "movimientos",
    href: "/movimientos",
    label: "Movimientos de stock",
    shortLabel: "Movimientos",
    group: "Operación",
    groupIndex: 1,
    icon: "arrow-left-right",
    shortcut: "G K",
    stage: 2,
    description: "Kardex trazable de ingresos, egresos, ajustes, recepciones y consumos.",
    plannedCapabilities: [
      "Registro inmutable con saldo anterior y saldo resultante",
      "Filtros por material, tipo de movimiento, usuario y rango de fechas",
      "Vinculación directa con órdenes de compra, recepciones e importaciones",
    ],
    tables: ["stock_movements", "materials", "locations"],
  },
  {
    id: "materiales",
    href: "/materiales",
    label: "Maestro de materiales",
    shortLabel: "Materiales",
    group: "Maestros",
    groupIndex: 2,
    icon: "boxes",
    shortcut: "G M",
    stage: 2,
    description: "Fuente única de verdad para códigos, descripciones, parámetros y clasificación por familias.",
    plannedCapabilities: [
      "Alta, edición inline y activación/desactivación de materiales",
      "Indicador visual de nivel (stock vs. mínimo y máximo) y semáforo de estado",
      "Panel lateral de detalle con uso en estructuras, OC abiertas y recepciones",
      "Clasificación automática por familias con corrección manual",
    ],
    tables: ["materials", "locations"],
  },
  {
    id: "estructuras",
    href: "/estructuras",
    label: "Estructuras (BOM)",
    shortLabel: "Estructuras",
    group: "Maestros",
    groupIndex: 2,
    icon: "network",
    shortcut: "G E",
    stage: 3,
    description: "Listas de materiales por máquina con agrupación por puesto y cálculo de capacidad armable.",
    plannedCapabilities: [
      "Vista dividida de máquinas y componentes",
      "Cálculo automático de unidades armables con stock actual y componente limitante",
      "Agrupación de componentes en lista plana o por puesto de trabajo",
      "Duplicado, renombrado y exportación a Excel por máquina o global",
    ],
    tables: ["machines", "bom_items", "materials", "workstations"],
  },
  {
    id: "puestos",
    href: "/puestos",
    label: "Puestos de trabajo",
    shortLabel: "Puestos",
    group: "Maestros",
    groupIndex: 2,
    icon: "wrench",
    shortcut: "G W",
    stage: 3,
    description: "Catálogo de puestos y sectores donde se consumen materiales en planta.",
    plannedCapabilities: [
      "Maestro de puestos con código, nombre, sector y estado",
      "Consulta de máquinas y componentes asignados a cada puesto",
      "Integración directa con estructuras BOM y detalle de demanda MRP",
    ],
    tables: ["workstations", "bom_items"],
  },
  {
    id: "produccion",
    href: "/produccion",
    label: "Planificación de producción",
    shortLabel: "Producción",
    group: "Planificación",
    groupIndex: 3,
    icon: "factory",
    shortcut: "G O",
    stage: 4,
    description: "Órdenes de producción con prioridad por fecha requerida y cobertura de stock.",
    plannedCapabilities: [
      "Gestión de órdenes (Planificada, Liberada, En proceso, Cerrada, Cancelada)",
      "Asignación secuencial de stock por fecha de vencimiento",
      "Indicador de cobertura de materiales y detalle de faltantes por orden",
    ],
    tables: ["production_orders", "machines", "bom_items", "materials"],
  },
  {
    id: "mrp",
    href: "/mrp",
    label: "MRP y necesidades",
    shortLabel: "Plan MRP",
    group: "Planificación",
    groupIndex: 3,
    icon: "calculator",
    shortcut: "G P",
    stage: 4,
    description: "Cálculo unificado de necesidades netas, fechas de liberación y pedido semanal.",
    plannedCapabilities: [
      "Cruce de demanda de órdenes abiertas, stock actual y OC confirmadas",
      "Cálculo de fecha de liberación (fecha requerida menos plazo de proveedor)",
      "Desglose de demanda por orden, máquina y puesto",
      "Generación de sugerencias de compra y consolidado de Pedido semanal",
    ],
    tables: ["materials", "production_orders", "bom_items", "purchase_orders"],
  },
  {
    id: "reposicion",
    href: "/reposicion",
    label: "Reposición mín. / máx.",
    shortLabel: "Reposición",
    group: "Planificación",
    groupIndex: 3,
    icon: "sliders-horizontal",
    shortcut: "G R",
    stage: 4,
    description: "Control de parámetros mínimos, máximos y plazos para disparar reposiciones.",
    plannedCapabilities: [
      "Detección automática de materiales con stock + OC menor o igual al mínimo",
      "Cálculo de cantidad sugerida para recuperar el máximo configurado",
      "Edición rápida de mínimos, máximos, plazo y proveedor",
    ],
    tables: ["materials", "purchase_orders"],
  },
  {
    id: "compras",
    href: "/compras",
    label: "Compras y OC",
    shortLabel: "Compras",
    group: "Abastecimiento",
    groupIndex: 4,
    icon: "shopping-cart",
    shortcut: "G C",
    stage: 5,
    description: "Órdenes de compra, confirmación de sugerencias y calendario de entregas previstas.",
    plannedCapabilities: [
      "Ciclo completo: Sugerida, Pendiente, Parcial, Recibida y Cancelada",
      "Confirmación individual o masiva de sugerencias generadas por MRP",
      "Calendario mensual de entregas previstas y alertas de OC atrasadas",
    ],
    tables: ["purchase_orders", "materials"],
  },
  {
    id: "recepciones",
    href: "/recepciones",
    label: "Recepciones",
    shortLabel: "Recepciones",
    group: "Abastecimiento",
    groupIndex: 4,
    icon: "package-plus",
    shortcut: "G B",
    stage: 5,
    description: "Registro de ingresos físicos vinculados a OC con impacto inmediato en stock y kardex.",
    plannedCapabilities: [
      "Recepciones totales o parciales contra órdenes de compra abiertas",
      "Actualización atómica de stock, estado de OC y movimiento en kardex",
      "Registro de remito/comprobante y ubicación física de ingreso",
    ],
    tables: ["purchase_receipts", "purchase_orders", "stock_movements", "materials"],
  },
  {
    id: "importar-exportar",
    href: "/importar-exportar",
    label: "Importar / Exportar Excel",
    shortLabel: "Excel",
    group: "Datos y control",
    groupIndex: 5,
    icon: "file-spreadsheet",
    shortcut: "G I",
    stage: 6,
    description: "Asistente incremental de 3 pasos con vista previa obligatoria y exportación XLSX.",
    plannedCapabilities: [
      "Importación progresiva de Stock, Estructuras (BOM) y Mínimos/Máximos",
      "Campos vacíos conservan valor anterior; ceros explícitos actualizan a 0",
      "Nunca elimina registros ausentes del archivo Excel",
      "Vista previa de nuevos, cambios, avisos y errores antes de confirmar",
    ],
    tables: ["import_batches", "import_batch_items", "materials", "bom_items"],
  },
  {
    id: "auditoria",
    href: "/auditoria",
    label: "Historial y auditoría",
    shortLabel: "Auditoría",
    group: "Datos y control",
    groupIndex: 5,
    icon: "history",
    shortcut: "G H",
    stage: 6,
    description: "Trazabilidad completa de cambios por usuario, entidad y lotes de importación.",
    plannedCapabilities: [
      "Registro detallado de altas, ediciones, movimientos y confirmaciones",
      "Comparación de estado anterior y posterior en cambios relevantes",
      "Historial de lotes de importación Excel con detalle por fila",
    ],
    tables: ["audit_logs", "import_batches"],
  },
];

export const NAV_GROUPS: NavGroup[] = [1, 2, 3, 4, 5].map((idx) => {
  const items = NAV_ITEMS.filter((i) => i.groupIndex === idx);
  return {
    index: idx,
    code: `0${idx}`,
    label: items[0]?.group ?? "",
    items,
  };
});

export function getNavItemByPath(pathname: string): NavItem {
  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  const prefix = NAV_ITEMS.find(
    (item) => item.href !== "/" && pathname.startsWith(item.href + "/")
  );
  return prefix ?? NAV_ITEMS[0];
}
