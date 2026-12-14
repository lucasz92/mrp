export type UserRole =
  | "admin"
  | "planificador"
  | "comprador"
  | "deposito"
  | "calidad"
  | "operador";

export type ProductionOrderStatus =
  | "Planificada"
  | "Liberada"
  | "En proceso"
  | "Cerrada"
  | "Cancelada";

export type PurchaseOrderStatus =
  | "Sugerida"
  | "Pendiente"
  | "Parcial"
  | "Recibida"
  | "Cancelada";

export type StockMovementType =
  | "ingreso"
  | "egreso"
  | "transferencia_salida"
  | "transferencia_entrada"
  | "ajuste_manual"
  | "ajuste_inventario"
  | "recepcion_oc"
  | "consumo_produccion"
  | "entrega_solicitud"
  | "importacion_excel"
  | "devolucion";

export type AlertType =
  | "bajo_minimo"
  | "sin_stock"
  | "sobre_maximo"
  | "faltante_produccion"
  | "oc_atrasada"
  | "recepcion_pendiente"
  | "sin_ubicacion"
  | "diferencia_inventario"
  | "datos_incompletos"
  | "calidad_pendiente"
  | "inconsistencia_datos";

export type AlertPriority = "baja" | "media" | "alta" | "critica";
export type AlertStatus = "abierta" | "vista" | "resuelta" | "descartada";
export type QualityStatus = "pendiente" | "aceptado" | "rechazado";

export interface Material {
  id: string;
  code: string;
  description: string;
  unit: string;
  category_id: string | null;
  category_label: string | null;
  brand: string | null;
  manufacturer: string | null;
  barcode: string | null;
  qr_code: string | null;
  stock: number;
  min_stock: number;
  max_stock: number;
  lead_time_days: number;
  requires_quality_inspection: boolean;
  default_supplier_id: string | null;
  supplier_label: string | null;
  default_location_id: string | null;
  location_label: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MaterialAttachment {
  id: string;
  material_id: string;
  file_kind: "image" | "datasheet" | "manual" | "pdf" | "other";
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_primary: boolean;
  sort_order: number;
  created_at: string;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  address: string | null;
  description: string | null;
  active: boolean;
}

export interface Location {
  id: string;
  warehouse_id: string;
  parent_id: string | null;
  code: string;
  name: string;
  sector: string | null;
  panol: string | null;
  row_code: string | null;
  column_code: string | null;
  level_code: string | null;
  position_code: string | null;
  location_type:
    | "almacenamiento"
    | "recepcion"
    | "cuarentena"
    | "despacho"
    | "transito";
  max_capacity: number | null;
  capacity_unit: string | null;
  allow_mixed_materials: boolean;
  restricted_category_id: string | null;
  barcode: string | null;
  qr_code: string | null;
  active: boolean;
}

export interface AlertItem {
  id: string;
  rule_code: string | null;
  alert_type: AlertType;
  priority: AlertPriority;
  status: AlertStatus;
  dedup_key: string;
  title: string;
  description: string;
  entity_type: string;
  entity_id: string | null;
  entity_code: string | null;
  recommended_action: string | null;
  action_href: string | null;
  detected_at: string;
  seen_at: string | null;
  resolved_at: string | null;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface DashboardSummary {
  connected: boolean;
  connectionError: string | null;
  materialsTotal: number;
  materialsWithoutStock: number;
  materialsLowMin: number;
  materialsNormal: number;
  materialsOverMax: number;
  materialsWithoutLocation: number;
  machinesCount: number;
  bomItemsCount: number;
  openProductionOrders: number;
  openPurchaseOrders: number;
  suggestedPurchaseOrders: number;
  overduePurchaseOrders: number;
  recentAudit: AuditLog[];
}
