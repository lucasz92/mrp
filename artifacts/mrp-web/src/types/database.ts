export type UserRole = "admin" | "planificador" | "comprador" | "deposito" | "operador";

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
  | "ajuste_positivo"
  | "ajuste_negativo"
  | "recepcion_oc"
  | "consumo_produccion"
  | "importacion_excel"
  | "transferencia";

export type MaterialHealthState =
  | "none"
  | "zero"
  | "short"
  | "low"
  | "ok"
  | "over";

export interface Material {
  id: string;
  code: string;
  description: string;
  unit: string;
  category: string | null;
  stock: number;
  min_stock: number;
  max_stock: number;
  lead_time_days: number;
  supplier: string | null;
  default_location_id: string | null;
  location_label: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Location {
  id: string;
  code: string;
  name: string;
  warehouse: string;
  zone: string | null;
  aisle: string | null;
  rack: string | null;
  level: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Workstation {
  id: string;
  code: string;
  name: string;
  sector: string | null;
  description: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Machine {
  id: string;
  code: string;
  name: string;
  family: string | null;
  description: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BomItem {
  id: string;
  machine_id: string;
  workstation_id: string | null;
  workstation_label: string;
  material_id: string;
  quantity: number;
  unit: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductionOrder {
  id: string;
  order_number: string;
  machine_id: string;
  quantity: number;
  due_date: string | null;
  status: ProductionOrderStatus;
  priority: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrder {
  id: string;
  po_number: string | null;
  material_id: string;
  supplier: string | null;
  quantity: number;
  received_quantity: number;
  expected_date: string | null;
  status: PurchaseOrderStatus;
  origin: "Manual" | "MRP" | "Reposicion";
  notes: string | null;
  created_at: string;
  updated_at: string;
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
