export interface NavItem {
  id: string;
  href: string;
  label: string;
  shortLabel: string;
  group: string;
  groupIndex: number;
  icon:
    | "layout-dashboard"
    | "bell"
    | "boxes"
    | "network"
    | "wrench"
    | "warehouse"
    | "arrow-left-right"
    | "clipboard-list"
    | "shopping-cart"
    | "package-plus"
    | "scan-barcode"
    | "shield-check"
    | "factory"
    | "calculator"
    | "sliders-horizontal"
    | "bar-chart-3"
    | "file-spreadsheet"
    | "history"
    | "settings"
    | "store"
    | "tags"
    | "map-pin";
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
    shortLabel: "Dashboard",
    group: "Operación",
    groupIndex: 1,
    icon: "layout-dashboard",
    shortcut: "G D",
    stage: 1,
    description:
      "Resumen operativo mobile-first de stock, alertas, órdenes abiertas y actividad.",
    plannedCapabilities: [
      "KPIs clicables conectados a Supabase PostgreSQL",
      "Resumen de alertas activas, próximas órdenes y distribución de stock",
      "Diseño mobile-first con accesos rápidos para planta y depósito",
    ],
    tables: ["materials", "alerts", "production_orders", "purchase_orders", "audit_logs"],
  },
  {
    id: "escanear",
    href: "/escanear",
    label: "Escanear código",
    shortLabel: "Escanear",
    group: "Operación",
    groupIndex: 1,
    icon: "scan-barcode",
    shortcut: "G X",
    stage: 1,
    description:
      "Herramienta principal en móvil para leer QR y códigos de barras de materiales o ubicaciones.",
    plannedCapabilities: [
      "Lectura con cámara trasera (QR, EAN-13, Code-128, Code-39) y lectores Bluetooth/USB",
      "Búsqueda unificada en materiales, códigos alternativos y ubicaciones de depósito",
      "Accesos directos inmediatos para consultar stock, transferir o recibir",
    ],
    tables: ["materials", "material_alt_codes", "locations", "material_locations"],
  },
  {
    id: "alertas",
    href: "/alertas",
    label: "Centro de alertas",
    shortLabel: "Alertas",
    group: "Operación",
    groupIndex: 1,
    icon: "bell",
    shortcut: "G A",
    stage: 7,
    description:
      "Detección centralizada de 11 tipos de alertas con prioridad, deduplicación y ciclo de vida.",
    plannedCapabilities: [
      "Stock bajo mínimo, sin stock, sobre máximo y faltantes de producción",
      "OC atrasadas, recepciones pendientes, calidad pendiente y sin ubicación",
      "Diferencias de inventario, datos incompletos e inconsistencias",
      "Estados abierta / vista / resuelta / descartada sin duplicados y con historial",
    ],
    tables: ["alerts", "alert_rules"],
  },
  {
    id: "materiales",
    href: "/materiales",
    label: "Catálogo y maestro de materiales",
    shortLabel: "Materiales",
    group: "Maestros",
    groupIndex: 2,
    icon: "boxes",
    shortcut: "G M",
    stage: 2,
    description:
      "Catálogo visual con fotos, PDFs en Supabase Storage, códigos alternativos, proveedores, barras y QR.",
    plannedCapabilities: [
      "Galería de múltiples fotografías, fichas técnicas y manuales PDF",
      "Código, descripción, familia, unidad, marca, fabricante y códigos alternativos",
      "Proveedores asociados, plazos, precios y código de barras / QR",
      "Edición inline, drawer de detalle e historial de cambios",
    ],
    tables: [
      "materials",
      "material_categories",
      "material_alt_codes",
      "material_attachments",
      "suppliers",
      "material_suppliers",
    ],
  },
  {
    id: "categorias",
    href: "/categorias",
    label: "Categorías de materiales",
    shortLabel: "Categorías",
    group: "Maestros",
    groupIndex: 2,
    icon: "tags",
    shortcut: "G G",
    stage: 2,
    description: "Familias jerárquicas para clasificar materiales y restringir ubicaciones.",
    plannedCapabilities: [
      "Crear categorías y subcategorías",
      "Clasificar materiales y asignar restricciones de ubicación",
    ],
    tables: ["material_categories", "materials", "locations"],
  },
  {
    id: "proveedores",
    href: "/proveedores",
    label: "Proveedores",
    shortLabel: "Proveedores",
    group: "Maestros",
    groupIndex: 2,
    icon: "store",
    shortcut: "G V",
    stage: 2,
    description: "Contactos, condiciones comerciales y plazos de entrega.",
    plannedCapabilities: [
      "Maestro de proveedores y contactos",
      "Condiciones de pago y plazo habitual de entrega",
      "Asociación con materiales y órdenes de compra",
    ],
    tables: ["suppliers", "material_suppliers", "purchase_orders"],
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
    stage: 4,
    description:
      "Modelos de máquinas, versiones BOM, agrupación por puesto y cálculo de capacidad armable.",
    plannedCapabilities: [
      "Versionado de BOM (borrador, activa, obsoleta) por máquina",
      "Agrupación en lista o por puesto de trabajo",
      "Cálculo automático de máquinas armables con stock actual y componente limitante",
    ],
    tables: ["machines", "bom_versions", "bom_items", "materials", "workstations"],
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
    stage: 4,
    description: "Catálogo de puestos y sectores donde se consumen materiales en planta.",
    plannedCapabilities: [
      "Maestro de puestos con código, nombre, sector y estado",
      "Consulta de estructuras y solicitudes internas por puesto",
    ],
    tables: ["workstations", "bom_items", "material_requests"],
  },
  {
    id: "inventario",
    href: "/inventario",
    label: "Depósitos",
    shortLabel: "Depósitos",
    group: "Depósito",
    groupIndex: 3,
    icon: "warehouse",
    shortcut: "G S",
    stage: 3,
    description: "Depósitos físicos con dirección, estado y relaciones con sus ubicaciones.",
    plannedCapabilities: [
      "Maestro de depósitos y direcciones",
      "Consulta de ubicaciones y existencias por depósito",
    ],
    tables: ["warehouses", "locations", "v_inventory_by_location"],
  },
  {
    id: "ubicaciones",
    href: "/ubicaciones",
    label: "Ubicaciones físicas",
    shortLabel: "Ubicaciones",
    group: "Depósito",
    groupIndex: 3,
    icon: "map-pin",
    shortcut: "G J",
    stage: 3,
    description: "Posiciones jerárquicas, capacidad y restricciones de almacenamiento.",
    plannedCapabilities: [
      "Jerarquía depósito, sector, pañol, fila, columna, nivel y posición",
      "Tipo, capacidad, restricciones de categoría y materiales mixtos",
      "Códigos de barras y etiquetas QR",
    ],
    tables: ["locations", "warehouses", "inventory_balances"],
  },
  {
    id: "movimientos",
    href: "/movimientos",
    label: "Libro de stock y conteos",
    shortLabel: "Movimientos",
    group: "Depósito",
    groupIndex: 3,
    icon: "arrow-left-right",
    shortcut: "G K",
    stage: 3,
    description:
      "Libro de movimientos inmutable, reservas para producción, conteos cíclicos e inventarios físicos.",
    plannedCapabilities: [
      "Stock físico, reservado, disponible y pendiente de recibir",
      "Libro de movimientos inmutable (entradas, salidas, transferencias y ajustes)",
      "Conteos cíclicos e inventarios físicos con diferencias y ajustes autorizados",
    ],
    tables: [
      "stock_movements",
      "stock_reservations",
      "inventory_counts",
      "inventory_count_items",
    ],
  },
  {
    id: "solicitudes",
    href: "/solicitudes",
    label: "Solicitudes internas",
    shortLabel: "Solicitudes",
    group: "Depósito",
    groupIndex: 3,
    icon: "clipboard-list",
    shortcut: "G Q",
    stage: 6,
    description:
      "Pedidos internos de materiales para puestos de trabajo o producción y entrega desde depósito.",
    plannedCapabilities: [
      "Solicitud por puesto de trabajo u orden de producción con prioridad",
      "Seguimiento de estado (pendiente, aprobada, parcial, entregada)",
      "Registro de entrega desde ubicación física con impacto en libro de stock",
    ],
    tables: ["material_requests", "material_request_items", "stock_movements"],
  },
  {
    id: "produccion",
    href: "/produccion",
    label: "Planificación de producción",
    shortLabel: "Producción",
    group: "Planificación",
    groupIndex: 4,
    icon: "factory",
    shortcut: "G O",
    stage: 5,
    description:
      "Órdenes de producción con versión BOM, reservas de stock por fecha y cobertura de materiales.",
    plannedCapabilities: [
      "Estados Planificada, Liberada, En proceso, Cerrada y Cancelada",
      "Asignación secuencial de stock por fecha requerida y generación de reservas",
      "Requerimientos y faltantes por orden y puesto",
    ],
    tables: ["production_orders", "production_requirements", "stock_reservations"],
  },
  {
    id: "mrp",
    href: "/mrp",
    label: "MRP y necesidades",
    shortLabel: "Plan MRP",
    group: "Planificación",
    groupIndex: 4,
    icon: "calculator",
    shortcut: "G P",
    stage: 5,
    description:
      "Cálculo unificado de necesidades netas, fechas de liberación y consolidado de pedido semanal.",
    plannedCapabilities: [
      "Cruce de demanda, stock físico/disponible y OC confirmadas",
      "Fechas de liberación según plazo de proveedor y detección de atrasos",
      "Generación de sugerencias de compra y Pedido semanal exportable",
    ],
    tables: ["materials", "production_requirements", "purchase_orders", "v_material_stock_summary"],
  },
  {
    id: "reposicion",
    href: "/reposicion",
    label: "Reposición mín. / máx.",
    shortLabel: "Reposición",
    group: "Planificación",
    groupIndex: 4,
    icon: "sliders-horizontal",
    shortcut: "G R",
    stage: 5,
    description:
      "Control de parámetros mínimos y máximos para disparar reposiciones automáticas.",
    plannedCapabilities: [
      "Detección de stock + OC menor o igual al mínimo y sugerencia hasta máximo",
      "Edición ágil de parámetros de reposición y proveedor preferido",
    ],
    tables: ["materials", "material_suppliers", "purchase_orders"],
  },
  {
    id: "compras",
    href: "/compras",
    label: "Compras y OC",
    shortLabel: "Compras",
    group: "Abastecimiento",
    groupIndex: 5,
    icon: "shopping-cart",
    shortcut: "G C",
    stage: 6,
    description:
      "Órdenes de compra por proveedor, confirmación de sugerencias y calendario de entregas.",
    plannedCapabilities: [
      "Ciclo Sugerida → Pendiente → Parcial → Recibida / Cancelada",
      "Calendario mensual de entregas previstas y alertas de OC vencidas",
    ],
    tables: ["purchase_orders", "suppliers", "material_suppliers"],
  },
  {
    id: "recepciones",
    href: "/recepciones",
    label: "Recepciones",
    shortLabel: "Recepciones",
    group: "Abastecimiento",
    groupIndex: 5,
    icon: "package-plus",
    shortcut: "G B",
    stage: 6,
    description:
      "Recepciones totales o parciales de OC con asignación de ubicación y derivación opcional a calidad.",
    plannedCapabilities: [
      "Recepciones parciales con actualización atómica de OC, ubicación y libro de stock",
      "Derivación automática a inspección de calidad si el material lo requiere",
    ],
    tables: ["purchase_receipts", "purchase_orders", "stock_movements", "material_locations"],
  },
  {
    id: "calidad",
    href: "/calidad",
    label: "Control de calidad",
    shortLabel: "Calidad",
    group: "Abastecimiento",
    groupIndex: 5,
    icon: "shield-check",
    shortcut: "G L",
    stage: 6,
    description:
      "Inspecciones opcionales de materiales recibidos con resultado aceptado, rechazado o pendiente.",
    plannedCapabilities: [
      "Activación opcional por material (requires_quality_inspection)",
      "Registro de cantidades aceptadas/rechazadas, lote, checklist y hallazgos",
    ],
    tables: ["quality_inspections", "purchase_receipts", "materials"],
  },
  {
    id: "reportes",
    href: "/reportes",
    label: "Reportes y consultas",
    shortLabel: "Reportes",
    group: "Datos y control",
    groupIndex: 6,
    icon: "bar-chart-3",
    shortcut: "G T",
    stage: 7,
    description:
      "Consultas operativas exportables: existencias, consumo, sin movimiento, atrasos y diferencias.",
    plannedCapabilities: [
      "Existencias por material y ubicación + historial de movimientos",
      "Materiales de mayor consumo y materiales sin movimiento",
      "Compras pendientes/atrasadas, faltantes de producción, mín./máx. y diferencias de inventario",
    ],
    tables: [
      "v_material_stock_summary",
      "stock_movements",
      "purchase_orders",
      "production_requirements",
      "inventory_count_items",
    ],
  },
  {
    id: "importar-exportar",
    href: "/importar-exportar",
    label: "Importar / Exportar Excel",
    shortLabel: "Excel",
    group: "Datos y control",
    groupIndex: 6,
    icon: "file-spreadsheet",
    shortcut: "G I",
    stage: 8,
    description:
      "Asistente incremental en 3 pasos con vista previa obligatoria, detección de duplicados y exportación XLSX.",
    plannedCapabilities: [
      "Nunca elimina registros ausentes; vacíos conservan valor; ceros actualizan a 0",
      "Detección de duplicados y vista previa detallada antes de aplicar",
      "Plantillas descargables y exportación XLSX de cada módulo",
    ],
    tables: ["import_batches", "import_batch_items", "materials", "bom_items"],
  },
  {
    id: "auditoria",
    href: "/auditoria",
    label: "Historial y auditoría",
    shortLabel: "Auditoría",
    group: "Datos y control",
    groupIndex: 6,
    icon: "history",
    shortcut: "G H",
    stage: 8,
    description:
      "Trazabilidad inmutable de cambios por usuario, entidad, valores anteriores/nuevos y lotes Excel.",
    plannedCapabilities: [
      "Registro inmutable de acciones por usuario y fecha",
      "Comparación de estado anterior/posterior e historial de importaciones",
    ],
    tables: ["audit_logs", "import_batches"],
  },
  {
    id: "configuracion",
    href: "/configuracion",
    label: "Configuración y usuarios",
    shortLabel: "Configuración",
    group: "Administración",
    groupIndex: 7,
    icon: "settings",
    shortcut: "G U",
    stage: 1,
    description:
      "Administración de usuarios, perfiles y permisos de acceso.",
    plannedCapabilities: [
      "Invitación de usuarios mediante Supabase Auth",
      "Asignación de los roles administrador, operador y consulta",
      "Activación y desactivación de perfiles",
    ],
    tables: ["profiles", "auth.users"],
  },
];

export const NAV_GROUPS: NavGroup[] = [1, 2, 3, 4, 5, 6, 7].map((idx) => {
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
