-- ============================================================================
-- Sistema Integrado de Gestión de Materiales, Depósito, Compras y MRP
-- Esquema definitivo para Supabase (PostgreSQL + Auth + Storage)
-- Inspiración funcional: ERPNext (solo materiales, depósito, compras, planta)
-- Fuente única persistente: Supabase (sin localStorage ni bases paralelas)
-- ============================================================================

create extension if not exists "pgcrypto";

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ============================================================================
-- 1. USUARIOS, ROLES Y PERMISOS (vinculado a Supabase Auth)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'operador' check (
    role in ('admin', 'planificador', 'comprador', 'deposito', 'calidad', 'operador')
  ),
  permissions jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- 2. PROVEEDORES
-- ============================================================================
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  tax_id text,
  contact_name text,
  email text,
  phone text,
  default_lead_time_days integer not null default 0 check (default_lead_time_days >= 0),
  payment_terms text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_suppliers_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. DEPÓSITOS Y UBICACIONES JERÁRQUICAS
--    Jerarquía: depósito -> sector -> pañol -> fila -> columna -> nivel -> posición
-- ============================================================================
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address text,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_warehouses_updated_at
  before update on public.warehouses
  for each row execute function public.set_updated_at();

-- Categorías / familias jerárquicas de materiales
create table if not exists public.material_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  parent_id uuid references public.material_categories(id) on delete set null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_material_categories_updated_at
  before update on public.material_categories
  for each row execute function public.set_updated_at();

create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  parent_id uuid references public.locations(id) on delete set null,
  code text not null unique,
  name text not null,
  sector text,
  panol text,
  row_code text,
  column_code text,
  level_code text,
  position_code text,
  location_type text not null default 'almacenamiento' check (
    location_type in ('almacenamiento', 'recepcion', 'cuarentena', 'despacho', 'transito')
  ),
  max_capacity numeric(14, 4) check (max_capacity is null or max_capacity >= 0),
  capacity_unit text,
  allow_mixed_materials boolean not null default true,
  restricted_category_id uuid references public.material_categories(id) on delete set null,
  barcode text unique,
  qr_code text unique,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_locations_warehouse on public.locations (warehouse_id);
create index if not exists idx_locations_hierarchy on public.locations (warehouse_id, sector, panol, row_code, column_code, level_code, position_code);

create trigger trg_locations_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. MAESTRO ÚNICO DE MATERIALES, CÓDIGOS ALTERNATIVOS, ADJUNTOS Y PROVEEDORES
-- ============================================================================
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null,
  unit text not null default 'UN',
  category_id uuid references public.material_categories(id) on delete set null,
  category_label text,
  brand text,
  manufacturer text,
  barcode text unique,
  qr_code text unique,
  stock numeric(14, 4) not null default 0,
  min_stock numeric(14, 4) not null default 0 check (min_stock >= 0),
  max_stock numeric(14, 4) not null default 0 check (max_stock >= 0),
  lead_time_days integer not null default 0 check (lead_time_days >= 0),
  requires_quality_inspection boolean not null default false,
  default_supplier_id uuid references public.suppliers(id) on delete set null,
  supplier_label text,
  default_location_id uuid references public.locations(id) on delete set null,
  location_label text,
  notes text,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_materials_code on public.materials (code);
create index if not exists idx_materials_category on public.materials (category_id);
create index if not exists idx_materials_barcode on public.materials (barcode) where barcode is not null;
create index if not exists idx_materials_active on public.materials (active);

create trigger trg_materials_updated_at
  before update on public.materials
  for each row execute function public.set_updated_at();

-- Códigos alternativos (fabricante, proveedor, EAN, interno)
create table if not exists public.material_alt_codes (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  code_type text not null default 'fabricante' check (
    code_type in ('fabricante', 'proveedor', 'ean', 'interno', 'otro')
  ),
  alt_code text not null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (material_id, code_type, alt_code)
);

create index if not exists idx_material_alt_codes_code on public.material_alt_codes (alt_code);

-- Imágenes, fichas técnicas, manuales y documentos PDF (en Supabase Storage)
create table if not exists public.material_attachments (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  file_kind text not null check (
    file_kind in ('image', 'datasheet', 'manual', 'pdf', 'other')
  ),
  storage_bucket text not null default 'material-assets',
  storage_path text not null,
  file_name text not null,
  mime_type text,
  file_size_bytes bigint,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_material_attachments_material on public.material_attachments (material_id, file_kind, sort_order);

-- Relación N:M entre materiales y proveedores con datos de compra
create table if not exists public.material_suppliers (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  supplier_sku text,
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  min_order_qty numeric(14, 4) check (min_order_qty is null or min_order_qty >= 0),
  unit_price numeric(14, 4) check (unit_price is null or unit_price >= 0),
  currency text not null default 'ARS',
  is_preferred boolean not null default false,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (material_id, supplier_id)
);

create trigger trg_material_suppliers_updated_at
  before update on public.material_suppliers
  for each row execute function public.set_updated_at();

-- Existencias distribuidas por material y ubicación física (N:M)
create table if not exists public.material_locations (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete restrict,
  quantity numeric(14, 4) not null default 0 check (quantity >= 0),
  is_primary boolean not null default false,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (material_id, location_id)
);

create index if not exists idx_material_locations_location on public.material_locations (location_id);

create trigger trg_material_locations_updated_at
  before update on public.material_locations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. PUESTOS DE TRABAJO, MÁQUINAS Y VERSIONES BOM
-- ============================================================================
create table if not exists public.workstations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  sector text,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_workstations_updated_at
  before update on public.workstations
  for each row execute function public.set_updated_at();

create table if not exists public.machines (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  family text,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_machines_updated_at
  before update on public.machines
  for each row execute function public.set_updated_at();

create table if not exists public.bom_versions (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  version_code text not null default 'v1',
  status text not null default 'activa' check (status in ('borrador', 'activa', 'obsoleta')),
  is_default boolean not null default true,
  effective_from date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (machine_id, version_code)
);

create trigger trg_bom_versions_updated_at
  before update on public.bom_versions
  for each row execute function public.set_updated_at();

create table if not exists public.bom_items (
  id uuid primary key default gen_random_uuid(),
  bom_version_id uuid not null references public.bom_versions(id) on delete cascade,
  machine_id uuid not null references public.machines(id) on delete cascade,
  workstation_id uuid references public.workstations(id) on delete set null,
  workstation_label text not null default '',
  material_id uuid not null references public.materials(id) on delete restrict,
  quantity numeric(14, 4) not null check (quantity > 0),
  unit text not null default 'UN',
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (bom_version_id, workstation_label, material_id)
);

create index if not exists idx_bom_items_version on public.bom_items (bom_version_id);
create index if not exists idx_bom_items_machine on public.bom_items (machine_id);
create index if not exists idx_bom_items_material on public.bom_items (material_id);

create trigger trg_bom_items_updated_at
  before update on public.bom_items
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. PLANIFICACIÓN DE PRODUCCIÓN Y REQUERIMIENTOS
-- ============================================================================
create table if not exists public.production_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  machine_id uuid not null references public.machines(id) on delete restrict,
  bom_version_id uuid references public.bom_versions(id) on delete set null,
  quantity numeric(14, 4) not null check (quantity > 0),
  due_date date,
  status text not null default 'Planificada' check (
    status in ('Planificada', 'Liberada', 'En proceso', 'Cerrada', 'Cancelada')
  ),
  priority integer not null default 100,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_production_orders_status_due on public.production_orders (status, due_date);

create trigger trg_production_orders_updated_at
  before update on public.production_orders
  for each row execute function public.set_updated_at();

create table if not exists public.production_requirements (
  id uuid primary key default gen_random_uuid(),
  production_order_id uuid not null references public.production_orders(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  workstation_id uuid references public.workstations(id) on delete set null,
  required_quantity numeric(14, 4) not null check (required_quantity >= 0),
  allocated_quantity numeric(14, 4) not null default 0 check (allocated_quantity >= 0),
  issued_quantity numeric(14, 4) not null default 0 check (issued_quantity >= 0),
  shortage_quantity numeric(14, 4) not null default 0 check (shortage_quantity >= 0),
  need_date date,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (production_order_id, material_id, workstation_id)
);

create trigger trg_production_requirements_updated_at
  before update on public.production_requirements
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. SOLICITUDES INTERNAS DE MATERIALES (para puestos o producción)
-- ============================================================================
create table if not exists public.material_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  workstation_id uuid references public.workstations(id) on delete set null,
  production_order_id uuid references public.production_orders(id) on delete set null,
  requested_by uuid references auth.users(id) on delete set null,
  needed_by_date date,
  priority text not null default 'media' check (priority in ('baja', 'media', 'alta', 'urgente')),
  status text not null default 'pendiente' check (
    status in ('borrador', 'pendiente', 'aprobada', 'parcial', 'entregada', 'rechazada', 'cancelada')
  ),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_material_requests_updated_at
  before update on public.material_requests
  for each row execute function public.set_updated_at();

create table if not exists public.material_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.material_requests(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  from_location_id uuid references public.locations(id) on delete set null,
  requested_quantity numeric(14, 4) not null check (requested_quantity > 0),
  delivered_quantity numeric(14, 4) not null default 0 check (delivered_quantity >= 0),
  status text not null default 'pendiente' check (
    status in ('pendiente', 'parcial', 'entregado', 'cancelado')
  ),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_material_request_items_updated_at
  before update on public.material_request_items
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. CONTROL DE INVENTARIO: LIBRO INMUTABLE, RESERVAS E INVENTARIOS FÍSICOS
-- ============================================================================
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete restrict,
  movement_type text not null check (
    movement_type in (
      'ingreso',
      'egreso',
      'transferencia_salida',
      'transferencia_entrada',
      'ajuste_manual',
      'ajuste_inventario',
      'recepcion_oc',
      'consumo_produccion',
      'entrega_solicitud',
      'importacion_excel',
      'devolucion'
    )
  ),
  from_location_id uuid references public.locations(id) on delete set null,
  to_location_id uuid references public.locations(id) on delete set null,
  quantity_delta numeric(14, 4) not null,
  previous_stock numeric(14, 4) not null,
  resulting_stock numeric(14, 4) not null,
  reference_type text,
  reference_id uuid,
  reference_code text,
  reason text,
  authorized_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_stock_movements_material on public.stock_movements (material_id, created_at desc);
create index if not exists idx_stock_movements_created_at on public.stock_movements (created_at desc);

create table if not exists public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid references public.locations(id) on delete set null,
  production_order_id uuid references public.production_orders(id) on delete cascade,
  material_request_id uuid references public.material_requests(id) on delete cascade,
  quantity_reserved numeric(14, 4) not null check (quantity_reserved > 0),
  quantity_consumed numeric(14, 4) not null default 0 check (quantity_consumed >= 0),
  status text not null default 'activa' check (status in ('activa', 'parcial', 'consumida', 'liberada')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_stock_reservations_material on public.stock_reservations (material_id, status);

create trigger trg_stock_reservations_updated_at
  before update on public.stock_reservations
  for each row execute function public.set_updated_at();

create table if not exists public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  count_number text not null unique,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  count_type text not null default 'ciclico' check (count_type in ('ciclico', 'general', 'por_ubicacion')),
  status text not null default 'borrador' check (
    status in ('borrador', 'en_curso', 'en_revision', 'cerrado', 'cancelado')
  ),
  scheduled_date date,
  completed_at timestamptz,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_inventory_counts_updated_at
  before update on public.inventory_counts
  for each row execute function public.set_updated_at();

create table if not exists public.inventory_count_items (
  id uuid primary key default gen_random_uuid(),
  inventory_count_id uuid not null references public.inventory_counts(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid references public.locations(id) on delete set null,
  system_quantity numeric(14, 4) not null default 0,
  counted_quantity numeric(14, 4),
  difference numeric(14, 4) generated always as (
    case when counted_quantity is null then null else counted_quantity - system_quantity end
  ) stored,
  adjustment_status text not null default 'pendiente' check (
    adjustment_status in ('pendiente', 'aprobado', 'rechazado', 'aplicado')
  ),
  adjustment_movement_id uuid references public.stock_movements(id) on delete set null,
  notes text,
  counted_by uuid references auth.users(id) on delete set null,
  counted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_inventory_count_items_count on public.inventory_count_items (inventory_count_id);

-- ============================================================================
-- 9. COMPRAS, RECEPCIONES PARCIALES Y CONTROL DE CALIDAD
-- ============================================================================
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  supplier_label text,
  material_id uuid not null references public.materials(id) on delete restrict,
  quantity numeric(14, 4) not null check (quantity > 0),
  received_quantity numeric(14, 4) not null default 0 check (received_quantity >= 0),
  unit_price numeric(14, 4) check (unit_price is null or unit_price >= 0),
  currency text not null default 'ARS',
  expected_date date,
  status text not null default 'Pendiente' check (
    status in ('Sugerida', 'Pendiente', 'Parcial', 'Recibida', 'Cancelada')
  ),
  origin text not null default 'Manual' check (
    origin in ('Manual', 'MRP', 'Reposicion', 'Solicitud')
  ),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_purchase_orders_material on public.purchase_orders (material_id);
create index if not exists idx_purchase_orders_status_date on public.purchase_orders (status, expected_date);

create trigger trg_purchase_orders_updated_at
  before update on public.purchase_orders
  for each row execute function public.set_updated_at();

create table if not exists public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid references public.locations(id) on delete set null,
  quantity numeric(14, 4) not null check (quantity > 0),
  receipt_date date not null default current_date,
  document_number text,
  quality_status text not null default 'no_requerida' check (
    quality_status in ('no_requerida', 'pendiente', 'aceptado', 'rechazado')
  ),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_purchase_receipts_date on public.purchase_receipts (receipt_date desc);

create table if not exists public.quality_inspections (
  id uuid primary key default gen_random_uuid(),
  inspection_number text not null unique,
  receipt_id uuid references public.purchase_receipts(id) on delete set null,
  material_id uuid not null references public.materials(id) on delete restrict,
  lot_number text,
  inspected_quantity numeric(14, 4) not null check (inspected_quantity > 0),
  accepted_quantity numeric(14, 4) not null default 0 check (accepted_quantity >= 0),
  rejected_quantity numeric(14, 4) not null default 0 check (rejected_quantity >= 0),
  status text not null default 'pendiente' check (status in ('pendiente', 'aceptado', 'rechazado')),
  checklist jsonb not null default '[]'::jsonb,
  findings text,
  inspector_id uuid references auth.users(id) on delete set null,
  inspected_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_quality_inspections_status on public.quality_inspections (status, created_at desc);

create trigger trg_quality_inspections_updated_at
  before update on public.quality_inspections
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 10. CENTRO DE ALERTAS Y REGLAS DE DETECCIÓN (con deduplicación garantizada)
-- ============================================================================
create table if not exists public.alert_rules (
  rule_code text primary key,
  name text not null,
  alert_type text not null,
  default_priority text not null default 'media' check (
    default_priority in ('baja', 'media', 'alta', 'critica')
  ),
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  rule_code text references public.alert_rules(rule_code) on delete set null,
  alert_type text not null check (
    alert_type in (
      'bajo_minimo',
      'sin_stock',
      'sobre_maximo',
      'faltante_produccion',
      'oc_atrasada',
      'recepcion_pendiente',
      'sin_ubicacion',
      'diferencia_inventario',
      'datos_incompletos',
      'calidad_pendiente',
      'inconsistencia_datos'
    )
  ),
  priority text not null default 'media' check (priority in ('baja', 'media', 'alta', 'critica')),
  status text not null default 'abierta' check (status in ('abierta', 'vista', 'resuelta', 'descartada')),
  dedup_key text not null,
  title text not null,
  description text not null,
  entity_type text not null,
  entity_id text,
  entity_code text,
  recommended_action text,
  action_href text,
  metadata jsonb not null default '{}'::jsonb,
  detected_at timestamptz not null default timezone('utc', now()),
  seen_at timestamptz,
  seen_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  resolution_note text
);

-- Evita duplicados entre alertas activas (abierta/vista) conservando el historial resuelto/descartado
create unique index if not exists idx_alerts_active_dedup
  on public.alerts (dedup_key)
  where status in ('abierta', 'vista');

create index if not exists idx_alerts_status_priority on public.alerts (status, priority, detected_at desc);

-- Reglas base del centro de alertas (catálogo de configuración del motor)
insert into public.alert_rules (rule_code, name, alert_type, default_priority)
values
  ('LOW_MIN_STOCK', 'Material debajo del mínimo', 'bajo_minimo', 'alta'),
  ('ZERO_STOCK', 'Material sin stock', 'sin_stock', 'critica'),
  ('OVER_MAX_STOCK', 'Material por encima del máximo', 'sobre_maximo', 'baja'),
  ('PROD_SHORTAGE', 'Faltante para producción', 'faltante_produccion', 'critica'),
  ('OVERDUE_PO', 'Orden de compra atrasada', 'oc_atrasada', 'alta'),
  ('PENDING_RECEIPT', 'Recepción pendiente', 'recepcion_pendiente', 'media'),
  ('MISSING_LOCATION', 'Material con stock sin ubicación', 'sin_ubicacion', 'media'),
  ('INVENTORY_DIFF', 'Diferencia detectada en inventario', 'diferencia_inventario', 'alta'),
  ('INCOMPLETE_MATERIAL', 'Material con datos incompletos', 'datos_incompletos', 'media'),
  ('PENDING_QC', 'Inspección de calidad pendiente', 'calidad_pendiente', 'alta'),
  ('DATA_INCONSISTENCY', 'Inconsistencia de datos', 'inconsistencia_datos', 'alta')
on conflict (rule_code) do nothing;

-- ============================================================================
-- 11. IMPORTACIONES EXCEL INCREMENTALES Y AUDITORÍA
-- ============================================================================
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  import_kind text not null check (
    import_kind in ('stock', 'bom', 'minmax', 'materials', 'locations', 'suppliers')
  ),
  file_name text not null,
  total_rows integer not null default 0,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  unchanged_count integer not null default 0,
  skipped_count integer not null default 0,
  error_count integer not null default 0,
  column_mapping jsonb not null default '{}'::jsonb,
  options jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.import_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.import_batches(id) on delete cascade,
  row_number integer not null,
  entity_key text not null,
  action text not null check (action in ('created', 'updated', 'unchanged', 'skipped', 'error', 'duplicate')),
  before_data jsonb,
  after_data jsonb,
  messages jsonb not null default '[]'::jsonb
);

create index if not exists idx_import_batch_items_batch on public.import_batch_items (batch_id);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);

-- ============================================================================
-- 12. VISTA CONSOLIDADA DE STOCK (Físico, Reservado, Disponible, Pendiente OC)
-- ============================================================================
create or replace view public.v_material_stock_summary as
select
  m.id as material_id,
  m.code,
  m.description,
  m.stock as physical_stock,
  coalesce(res.reserved_qty, 0) as reserved_stock,
  m.stock - coalesce(res.reserved_qty, 0) as available_stock,
  coalesce(po.incoming_qty, 0) as incoming_stock
from public.materials m
left join (
  select
    material_id,
    sum(greatest(0, quantity_reserved - quantity_consumed)) as reserved_qty
  from public.stock_reservations
  where status in ('activa', 'parcial')
  group by material_id
) res on res.material_id = m.id
left join (
  select
    material_id,
    sum(greatest(0, quantity - received_quantity)) as incoming_qty
  from public.purchase_orders
  where status in ('Pendiente', 'Parcial')
  group by material_id
) po on po.material_id = m.id;

-- ============================================================================
-- 13. SUPABASE STORAGE: BUCKET PARA IMÁGENES, FICHAS TÉCNICAS Y MANUALES PDF
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('material-assets', 'material-assets', false)
on conflict (id) do nothing;

drop policy if exists "authenticated_read_material_assets" on storage.objects;
create policy "authenticated_read_material_assets"
  on storage.objects for select to authenticated
  using (bucket_id = 'material-assets');

drop policy if exists "authenticated_insert_material_assets" on storage.objects;
create policy "authenticated_insert_material_assets"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'material-assets');

drop policy if exists "authenticated_delete_material_assets" on storage.objects;
create policy "authenticated_delete_material_assets"
  on storage.objects for delete to authenticated
  using (bucket_id = 'material-assets');

-- ============================================================================
-- 14. ROW LEVEL SECURITY (RLS) + INMUTABILIDAD DE KARDEX Y AUDITORÍA
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'suppliers',
    'warehouses',
    'material_categories',
    'locations',
    'materials',
    'material_alt_codes',
    'material_attachments',
    'material_suppliers',
    'material_locations',
    'workstations',
    'machines',
    'bom_versions',
    'bom_items',
    'production_orders',
    'production_requirements',
    'material_requests',
    'material_request_items',
    'stock_reservations',
    'inventory_counts',
    'inventory_count_items',
    'purchase_orders',
    'purchase_receipts',
    'quality_inspections',
    'alert_rules',
    'alerts',
    'import_batches',
    'import_batch_items'
  ]
  loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('drop policy if exists "authenticated_all_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "authenticated_all_%I" on public.%I for all to authenticated using (true) with check (true);',
      tbl, tbl
    );
  end loop;
end $$;

-- Tablas inmutables: solo SELECT e INSERT (sin UPDATE ni DELETE)
alter table public.stock_movements enable row level security;
drop policy if exists "authenticated_select_stock_movements" on public.stock_movements;
drop policy if exists "authenticated_insert_stock_movements" on public.stock_movements;
create policy "authenticated_select_stock_movements"
  on public.stock_movements for select to authenticated using (true);
create policy "authenticated_insert_stock_movements"
  on public.stock_movements for insert to authenticated with check (true);

alter table public.audit_logs enable row level security;
drop policy if exists "authenticated_select_audit_logs" on public.audit_logs;
drop policy if exists "authenticated_insert_audit_logs" on public.audit_logs;
create policy "authenticated_select_audit_logs"
  on public.audit_logs for select to authenticated using (true);
create policy "authenticated_insert_audit_logs"
  on public.audit_logs for insert to authenticated with check (true);
