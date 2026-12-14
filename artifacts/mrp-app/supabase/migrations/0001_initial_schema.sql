-- ============================================================================
-- Sistema Integrado de Gestión de Materiales, Depósito, Compras y MRP (v2)
-- Esquema definitivo para Supabase (PostgreSQL 15+ · Auth · Storage)
-- Inspiración funcional: ERPNext (materiales, depósito, compras, calidad, MRP)
-- Fuente única persistente: Supabase · Autenticación: Supabase Auth + RLS
-- Sin acceso anónimo · Existencias solo en inventory_balances vía RPC atómica
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- Funciones utilitarias de timestamps e inmutabilidad
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create or replace function public.prevent_immutable_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'La tabla %.% es inmutable: no se permite % registros históricos. Utilice un movimiento compensatorio.',
    tg_table_schema, tg_table_name, tg_op;
end;
$$;

-- ============================================================================
-- 1. SEGURIDAD, USUARIOS Y ROLES (100% Supabase Auth)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'operador' check (
    role in ('admin', 'planificador', 'comprador', 'deposito', 'calidad', 'operador')
  ),
  permissions jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Alta automática de perfil cuando se crea un usuario en Supabase Auth
-- El primer usuario del sistema recibe rol 'admin'; los siguientes 'operador'.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_first_user boolean;
begin
  select not exists (select 1 from public.profiles) into is_first_user;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@local.invalid'),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    case when is_first_user then 'admin' else 'operador' end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Helpers RLS
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.active = true
  limit 1;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.active = true
  );
$$;

create or replace function public.has_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = any(allowed_roles), false);
$$;

-- ============================================================================
-- 2. PROVEEDORES, DEPÓSITOS, CATEGORÍAS Y UBICACIONES JERÁRQUICAS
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

drop trigger if exists trg_suppliers_updated_at on public.suppliers;
create trigger trg_suppliers_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();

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

drop trigger if exists trg_warehouses_updated_at on public.warehouses;
create trigger trg_warehouses_updated_at
  before update on public.warehouses
  for each row execute function public.set_updated_at();

create table if not exists public.material_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  parent_id uuid references public.material_categories(id) on delete restrict,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (parent_id is null or parent_id <> id)
);

drop trigger if exists trg_material_categories_updated_at on public.material_categories;
create trigger trg_material_categories_updated_at
  before update on public.material_categories
  for each row execute function public.set_updated_at();

create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  parent_id uuid references public.locations(id) on delete restrict,
  code text not null unique,
  name text not null,
  sector text,
  panol text,
  row_code text,
  column_code text,
  level_code text,
  position_code text,
  location_type text not null default 'almacenamiento' check (
    location_type in ('almacenamiento', 'recepcion', 'cuarentena', 'rechazo', 'despacho', 'transito')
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
  updated_at timestamptz not null default timezone('utc', now()),
  check (parent_id is null or parent_id <> id)
);

create index if not exists idx_locations_warehouse on public.locations (warehouse_id);
create index if not exists idx_locations_type on public.locations (location_type);
create index if not exists idx_locations_hierarchy
  on public.locations (warehouse_id, sector, panol, row_code, column_code, level_code, position_code);

drop trigger if exists trg_locations_updated_at on public.locations;
create trigger trg_locations_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. MAESTRO DE MATERIALES, CÓDIGOS ALT., ADJUNTOS, PROVEEDORES, LOTES Y SALDOS
--    Sin columna materials.stock ni *_label redundantes.
-- ============================================================================
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null,
  item_kind text not null default 'comprado' check (
    item_kind in ('comprado', 'subconjunto', 'consumible')
  ),
  stock_unit text not null default 'UN',
  consumption_unit text not null default 'UN',
  consumption_to_stock_factor numeric(14, 6) not null default 1 check (consumption_to_stock_factor > 0),
  category_id uuid references public.material_categories(id) on delete set null,
  brand text,
  manufacturer text,
  barcode text unique,
  qr_code text unique,
  min_stock numeric(14, 4) not null default 0 check (min_stock >= 0),
  max_stock numeric(14, 4) not null default 0 check (max_stock >= 0),
  lead_time_days integer not null default 0 check (lead_time_days >= 0),
  requires_quality_inspection boolean not null default false,
  requires_lot_tracking boolean not null default false,
  default_supplier_id uuid references public.suppliers(id) on delete set null,
  default_location_id uuid references public.locations(id) on delete set null,
  notes text,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (max_stock = 0 or max_stock >= min_stock)
);

create index if not exists idx_materials_category on public.materials (category_id);
create index if not exists idx_materials_active on public.materials (active);
create index if not exists idx_materials_kind on public.materials (item_kind);

drop trigger if exists trg_materials_updated_at on public.materials;
create trigger trg_materials_updated_at
  before update on public.materials
  for each row execute function public.set_updated_at();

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

create table if not exists public.material_attachments (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  file_kind text not null check (
    file_kind in ('image', 'datasheet', 'manual', 'pdf', 'other')
  ),
  storage_bucket text not null default 'material-assets',
  storage_path text not null unique,
  file_name text not null,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_material_attachments_material
  on public.material_attachments (material_id, file_kind, sort_order);
create unique index if not exists idx_material_attachments_primary_image
  on public.material_attachments (material_id)
  where is_primary = true and file_kind = 'image';

create table if not exists public.material_suppliers (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_sku text,
  purchase_unit text not null default 'UN',
  purchase_to_stock_factor numeric(14, 6) not null default 1 check (purchase_to_stock_factor > 0),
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

create unique index if not exists idx_material_suppliers_preferred
  on public.material_suppliers (material_id)
  where is_preferred = true;

drop trigger if exists trg_material_suppliers_updated_at on public.material_suppliers;
create trigger trg_material_suppliers_updated_at
  before update on public.material_suppliers
  for each row execute function public.set_updated_at();

create table if not exists public.material_lots (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete restrict,
  lot_number text not null,
  manufacturer_lot text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  received_date date not null default current_date,
  expiration_date date,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (material_id, lot_number),
  check (expiration_date is null or expiration_date >= received_date)
);

create index if not exists idx_material_lots_material on public.material_lots (material_id);
create index if not exists idx_material_lots_expiration on public.material_lots (expiration_date)
  where expiration_date is not null;

-- Fuente única de verdad de existencias (modificada únicamente por funciones RPC)
create table if not exists public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid not null references public.locations(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete restrict,
  stock_status text not null default 'disponible' check (
    stock_status in ('disponible', 'cuarentena', 'rechazado')
  ),
  quantity numeric(14, 4) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default timezone('utc', now()),
  unique nulls not distinct (material_id, location_id, lot_id, stock_status)
);

create index if not exists idx_inventory_balances_material on public.inventory_balances (material_id, stock_status);
create index if not exists idx_inventory_balances_location on public.inventory_balances (location_id);
create index if not exists idx_inventory_balances_lot on public.inventory_balances (lot_id) where lot_id is not null;

drop trigger if exists trg_inventory_balances_updated_at on public.inventory_balances;
create trigger trg_inventory_balances_updated_at
  before update on public.inventory_balances
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. INGENIERÍA: PUESTOS, MÁQUINAS Y BOM MULTINIVEL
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

drop trigger if exists trg_workstations_updated_at on public.workstations;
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

drop trigger if exists trg_machines_updated_at on public.machines;
create trigger trg_machines_updated_at
  before update on public.machines
  for each row execute function public.set_updated_at();

create table if not exists public.bom_versions (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid references public.machines(id) on delete restrict,
  assembly_material_id uuid references public.materials(id) on delete restrict,
  version_code text not null default 'v1',
  status text not null default 'borrador' check (status in ('borrador', 'activa', 'obsoleta')),
  is_default boolean not null default false,
  effective_from date,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (((machine_id is not null)::int + (assembly_material_id is not null)::int) = 1),
  check (not is_default or status = 'activa')
);

create unique index if not exists idx_bom_versions_machine_ver
  on public.bom_versions (machine_id, version_code) where machine_id is not null;
create unique index if not exists idx_bom_versions_assembly_ver
  on public.bom_versions (assembly_material_id, version_code) where assembly_material_id is not null;
create unique index if not exists idx_bom_versions_machine_default
  on public.bom_versions (machine_id) where is_default = true and machine_id is not null;
create unique index if not exists idx_bom_versions_assembly_default
  on public.bom_versions (assembly_material_id) where is_default = true and assembly_material_id is not null;

drop trigger if exists trg_bom_versions_updated_at on public.bom_versions;
create trigger trg_bom_versions_updated_at
  before update on public.bom_versions
  for each row execute function public.set_updated_at();

create table if not exists public.bom_items (
  id uuid primary key default gen_random_uuid(),
  bom_version_id uuid not null references public.bom_versions(id) on delete cascade,
  workstation_id uuid references public.workstations(id) on delete restrict,
  material_id uuid not null references public.materials(id) on delete restrict,
  quantity numeric(14, 4) not null check (quantity > 0),
  consumption_unit text not null default 'UN',
  conversion_to_stock numeric(14, 6) not null default 1 check (conversion_to_stock > 0),
  stock_quantity numeric(14, 4) generated always as (quantity * conversion_to_stock) stored,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique nulls not distinct (bom_version_id, workstation_id, material_id)
);

create index if not exists idx_bom_items_version on public.bom_items (bom_version_id);
create index if not exists idx_bom_items_material on public.bom_items (material_id);

drop trigger if exists trg_bom_items_updated_at on public.bom_items;
create trigger trg_bom_items_updated_at
  before update on public.bom_items
  for each row execute function public.set_updated_at();

-- Prevención de ciclos en BOM multinivel
create or replace function public.prevent_bom_cycle()
returns trigger
language plpgsql
as $$
declare
  parent_mat uuid;
  has_cycle boolean;
begin
  select assembly_material_id into parent_mat
  from public.bom_versions
  where id = new.bom_version_id;

  if parent_mat is null then
    return new;
  end if;

  if parent_mat = new.material_id then
    raise exception 'Ciclo detectado en BOM: un subconjunto no puede contenerse a sí mismo.';
  end if;

  with recursive tree as (
    select bi.material_id as child_id, 1 as depth
    from public.bom_versions bv
    join public.bom_items bi on bi.bom_version_id = bv.id
    where bv.assembly_material_id = new.material_id
      and bv.status = 'activa'
    union all
    select bi.material_id, t.depth + 1
    from tree t
    join public.bom_versions bv on bv.assembly_material_id = t.child_id and bv.status = 'activa'
    join public.bom_items bi on bi.bom_version_id = bv.id
    where t.depth < 20
  )
  select exists (select 1 from tree where child_id = parent_mat) into has_cycle;

  if has_cycle then
    raise exception 'Ciclo detectado en BOM multinivel para el material %.', new.material_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_bom_cycle on public.bom_items;
create trigger trg_prevent_bom_cycle
  before insert or update of bom_version_id, material_id on public.bom_items
  for each row execute function public.prevent_bom_cycle();

-- ============================================================================
-- 5. COMPRAS MULTI-ÍTEM, RECEPCIONES PARCIALES Y CONTROL DE CALIDAD
-- ============================================================================
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  currency text not null default 'ARS',
  order_date date not null default current_date,
  status text not null default 'borrador' check (
    status in ('borrador', 'sugerida', 'emitida', 'parcial', 'recibida', 'cancelada')
  ),
  origin text not null default 'manual' check (
    origin in ('manual', 'mrp', 'reposicion', 'solicitud')
  ),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_purchase_orders_supplier on public.purchase_orders (supplier_id);
create index if not exists idx_purchase_orders_status on public.purchase_orders (status, order_date desc);

drop trigger if exists trg_purchase_orders_updated_at on public.purchase_orders;
create trigger trg_purchase_orders_updated_at
  before update on public.purchase_orders
  for each row execute function public.set_updated_at();

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  line_number integer not null check (line_number > 0),
  material_id uuid not null references public.materials(id) on delete restrict,
  purchase_unit text not null default 'UN',
  conversion_to_stock numeric(14, 6) not null default 1 check (conversion_to_stock > 0),
  ordered_purchase_qty numeric(14, 4) not null check (ordered_purchase_qty > 0),
  ordered_stock_qty numeric(14, 4) generated always as (ordered_purchase_qty * conversion_to_stock) stored,
  received_stock_qty numeric(14, 4) not null default 0 check (received_stock_qty >= 0),
  unit_price numeric(14, 4) check (unit_price is null or unit_price >= 0),
  expected_date date not null,
  status text not null default 'pendiente' check (
    status in ('pendiente', 'parcial', 'recibida', 'cancelada')
  ),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (purchase_order_id, line_number),
  check (received_stock_qty <= ordered_purchase_qty * conversion_to_stock)
);

create index if not exists idx_po_items_material_status_date
  on public.purchase_order_items (material_id, status, expected_date);
create index if not exists idx_po_items_po on public.purchase_order_items (purchase_order_id);

drop trigger if exists trg_purchase_order_items_updated_at on public.purchase_order_items;
create trigger trg_purchase_order_items_updated_at
  before update on public.purchase_order_items
  for each row execute function public.set_updated_at();

create table if not exists public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  receipt_date date not null default current_date,
  document_number text,
  status text not null default 'confirmada' check (status in ('borrador', 'confirmada', 'anulada')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_purchase_receipts_po on public.purchase_receipts (purchase_order_id);
create index if not exists idx_purchase_receipts_date on public.purchase_receipts (receipt_date desc);

create table if not exists public.purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.purchase_receipts(id) on delete cascade,
  purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid not null references public.locations(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete restrict,
  received_purchase_qty numeric(14, 4) not null check (received_purchase_qty > 0),
  conversion_to_stock numeric(14, 6) not null default 1 check (conversion_to_stock > 0),
  received_stock_qty numeric(14, 4) generated always as (received_purchase_qty * conversion_to_stock) stored,
  quality_status text not null default 'no_requerida' check (
    quality_status in ('no_requerida', 'en_cuarentena', 'parcial', 'aprobada', 'rechazada')
  ),
  notes text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_purchase_receipt_items_receipt on public.purchase_receipt_items (receipt_id);
create index if not exists idx_purchase_receipt_items_poi on public.purchase_receipt_items (purchase_order_item_id);

create table if not exists public.quality_inspections (
  id uuid primary key default gen_random_uuid(),
  inspection_number text not null unique,
  receipt_item_id uuid not null references public.purchase_receipt_items(id) on delete restrict,
  material_id uuid not null references public.materials(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete restrict,
  quarantine_location_id uuid not null references public.locations(id) on delete restrict,
  inspected_quantity numeric(14, 4) not null check (inspected_quantity > 0),
  accepted_quantity numeric(14, 4) not null default 0 check (accepted_quantity >= 0),
  rejected_quantity numeric(14, 4) not null default 0 check (rejected_quantity >= 0),
  pending_quantity numeric(14, 4) generated always as (
    inspected_quantity - accepted_quantity - rejected_quantity
  ) stored,
  status text not null default 'pendiente' check (status in ('pendiente', 'parcial', 'cerrada')),
  checklist jsonb not null default '[]'::jsonb,
  findings text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (accepted_quantity + rejected_quantity <= inspected_quantity)
);

create index if not exists idx_quality_inspections_status
  on public.quality_inspections (status, created_at desc);

drop trigger if exists trg_quality_inspections_updated_at on public.quality_inspections;
create trigger trg_quality_inspections_updated_at
  before update on public.quality_inspections
  for each row execute function public.set_updated_at();

create table if not exists public.quality_inspection_events (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.quality_inspections(id) on delete cascade,
  decision text not null check (decision in ('aceptado', 'rechazado')),
  quantity numeric(14, 4) not null check (quantity > 0),
  destination_location_id uuid not null references public.locations(id) on delete restrict,
  transfer_group_id uuid not null,
  notes text,
  inspector_id uuid not null references public.profiles(id) on delete restrict,
  decided_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_qc_events_inspection on public.quality_inspection_events (inspection_id, decided_at desc);

-- ============================================================================
-- 6. PRODUCCIÓN, REQUERIMIENTOS, MRP ACUMULATIVO Y SOLICITUDES INTERNAS
-- ============================================================================
create table if not exists public.production_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  machine_id uuid references public.machines(id) on delete restrict,
  assembly_material_id uuid references public.materials(id) on delete restrict,
  bom_version_id uuid not null references public.bom_versions(id) on delete restrict,
  quantity numeric(14, 4) not null check (quantity > 0),
  due_date date not null,
  priority integer not null default 100,
  status text not null default 'planificada' check (
    status in ('planificada', 'liberada', 'en_proceso', 'cerrada', 'cancelada')
  ),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (((machine_id is not null)::int + (assembly_material_id is not null)::int) = 1)
);

create index if not exists idx_production_orders_status_due
  on public.production_orders (status, due_date, priority);

drop trigger if exists trg_production_orders_updated_at on public.production_orders;
create trigger trg_production_orders_updated_at
  before update on public.production_orders
  for each row execute function public.set_updated_at();

create table if not exists public.production_requirements (
  id uuid primary key default gen_random_uuid(),
  production_order_id uuid not null references public.production_orders(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  workstation_id uuid references public.workstations(id) on delete restrict,
  required_quantity numeric(14, 4) not null check (required_quantity > 0),
  reserved_quantity numeric(14, 4) not null default 0 check (reserved_quantity >= 0),
  issued_quantity numeric(14, 4) not null default 0 check (issued_quantity >= 0),
  shortage_quantity numeric(14, 4) not null default 0 check (shortage_quantity >= 0),
  need_date date not null,
  updated_at timestamptz not null default timezone('utc', now()),
  unique nulls not distinct (production_order_id, material_id, workstation_id),
  check (issued_quantity <= required_quantity),
  check (reserved_quantity <= required_quantity)
);

drop trigger if exists trg_production_requirements_updated_at on public.production_requirements;
create trigger trg_production_requirements_updated_at
  before update on public.production_requirements
  for each row execute function public.set_updated_at();

create table if not exists public.mrp_runs (
  id uuid primary key default gen_random_uuid(),
  run_at timestamptz not null default timezone('utc', now()),
  horizon_date date,
  triggered_by uuid references public.profiles(id) on delete set null,
  orders_evaluated integer not null default 0,
  suggestions_created integer not null default 0,
  parameters jsonb not null default '{}'::jsonb
);

create table if not exists public.mrp_suggestions (
  id uuid primary key default gen_random_uuid(),
  mrp_run_id uuid not null references public.mrp_runs(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  supplier_id uuid references public.suppliers(id) on delete set null,
  demand_source text not null check (demand_source in ('produccion', 'reposicion_minmax')),
  production_order_id uuid references public.production_orders(id) on delete set null,
  required_stock_qty numeric(14, 4) not null check (required_stock_qty > 0),
  suggested_purchase_qty numeric(14, 4) not null check (suggested_purchase_qty > 0),
  purchase_unit text not null default 'UN',
  need_date date not null,
  suggested_order_date date not null,
  status text not null default 'pendiente' check (
    status in ('pendiente', 'convertida_oc', 'descartada')
  ),
  purchase_order_item_id uuid references public.purchase_order_items(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_mrp_suggestions_run on public.mrp_suggestions (mrp_run_id, demand_source);
create index if not exists idx_mrp_suggestions_status on public.mrp_suggestions (status, suggested_order_date);

create table if not exists public.material_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  workstation_id uuid references public.workstations(id) on delete restrict,
  production_order_id uuid references public.production_orders(id) on delete set null,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  needed_by_date date,
  priority text not null default 'media' check (priority in ('baja', 'media', 'alta', 'urgente')),
  status text not null default 'pendiente' check (
    status in ('borrador', 'pendiente', 'aprobada', 'parcial', 'entregada', 'rechazada', 'cancelada')
  ),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_material_requests_updated_at on public.material_requests;
create trigger trg_material_requests_updated_at
  before update on public.material_requests
  for each row execute function public.set_updated_at();

create table if not exists public.material_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.material_requests(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  preferred_location_id uuid references public.locations(id) on delete set null,
  requested_quantity numeric(14, 4) not null check (requested_quantity > 0),
  delivered_quantity numeric(14, 4) not null default 0 check (delivered_quantity >= 0),
  status text not null default 'pendiente' check (
    status in ('pendiente', 'parcial', 'entregado', 'cancelado')
  ),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (delivered_quantity <= requested_quantity)
);

drop trigger if exists trg_material_request_items_updated_at on public.material_request_items;
create trigger trg_material_request_items_updated_at
  before update on public.material_request_items
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. KARDEX INMUTABLE, RESERVAS (XOR) E INVENTARIOS FÍSICOS
-- ============================================================================
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  transfer_group_id uuid,
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid not null references public.locations(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete restrict,
  stock_status text not null default 'disponible' check (
    stock_status in ('disponible', 'cuarentena', 'rechazado')
  ),
  movement_type text not null check (
    movement_type in (
      'ingreso_manual',
      'egreso_manual',
      'transferencia_salida',
      'transferencia_entrada',
      'recepcion_oc',
      'calidad_liberacion_salida',
      'calidad_liberacion_entrada',
      'calidad_rechazo_salida',
      'calidad_rechazo_entrada',
      'consumo_produccion',
      'entrega_solicitud',
      'ajuste_inventario',
      'importacion_excel',
      'reversion_compensatoria',
      'devolucion'
    )
  ),
  quantity_delta numeric(14, 4) not null check (quantity_delta <> 0),
  previous_balance numeric(14, 4) not null check (previous_balance >= 0),
  resulting_balance numeric(14, 4) not null check (resulting_balance >= 0),
  reversed_movement_id uuid references public.stock_movements(id) on delete restrict,
  reference_type text,
  reference_id uuid,
  reference_code text,
  reason text,
  authorized_by uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  check (resulting_balance = previous_balance + quantity_delta)
);

create index if not exists idx_stock_movements_material on public.stock_movements (material_id, created_at desc);
create index if not exists idx_stock_movements_location on public.stock_movements (location_id, created_at desc);
create index if not exists idx_stock_movements_transfer on public.stock_movements (transfer_group_id)
  where transfer_group_id is not null;
create index if not exists idx_stock_movements_created_at on public.stock_movements (created_at desc);

drop trigger if exists trg_stock_movements_immutable on public.stock_movements;
create trigger trg_stock_movements_immutable
  before update or delete on public.stock_movements
  for each row execute function public.prevent_immutable_mutation();

create table if not exists public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid references public.locations(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete restrict,
  production_order_id uuid references public.production_orders(id) on delete cascade,
  material_request_id uuid references public.material_requests(id) on delete cascade,
  quantity_reserved numeric(14, 4) not null check (quantity_reserved > 0),
  quantity_consumed numeric(14, 4) not null default 0 check (quantity_consumed >= 0),
  status text not null default 'activa' check (status in ('activa', 'parcial', 'consumida', 'liberada')),
  created_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (((production_order_id is not null)::int + (material_request_id is not null)::int) = 1),
  check (quantity_consumed <= quantity_reserved)
);

create index if not exists idx_stock_reservations_material on public.stock_reservations (material_id, status);

drop trigger if exists trg_stock_reservations_updated_at on public.stock_reservations;
create trigger trg_stock_reservations_updated_at
  before update on public.stock_reservations
  for each row execute function public.set_updated_at();

create table if not exists public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  count_number text not null unique,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  count_type text not null default 'ciclico' check (count_type in ('ciclico', 'general', 'por_ubicacion')),
  status text not null default 'borrador' check (
    status in ('borrador', 'en_curso', 'en_revision', 'cerrado', 'cancelado')
  ),
  scheduled_date date,
  completed_at timestamptz,
  notes text,
  created_by uuid references public.profiles(id) on delete restrict,
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_inventory_counts_updated_at on public.inventory_counts;
create trigger trg_inventory_counts_updated_at
  before update on public.inventory_counts
  for each row execute function public.set_updated_at();

create table if not exists public.inventory_count_items (
  id uuid primary key default gen_random_uuid(),
  inventory_count_id uuid not null references public.inventory_counts(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid not null references public.locations(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete restrict,
  stock_status text not null default 'disponible' check (
    stock_status in ('disponible', 'cuarentena', 'rechazado')
  ),
  system_quantity numeric(14, 4) not null default 0 check (system_quantity >= 0),
  counted_quantity numeric(14, 4) check (counted_quantity is null or counted_quantity >= 0),
  difference numeric(14, 4) generated always as (
    case when counted_quantity is null then null else counted_quantity - system_quantity end
  ) stored,
  adjustment_status text not null default 'pendiente' check (
    adjustment_status in ('pendiente', 'aprobado', 'rechazado', 'aplicado')
  ),
  adjustment_movement_id uuid references public.stock_movements(id) on delete restrict,
  notes text,
  counted_by uuid references public.profiles(id) on delete set null,
  counted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_inventory_count_items_count on public.inventory_count_items (inventory_count_id);

-- ============================================================================
-- 8. ALERTAS, IMPORTACIONES REVERSIBLES Y AUDITORÍA INMUTABLE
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
  seen_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolution_note text
);

create unique index if not exists idx_alerts_active_dedup
  on public.alerts (dedup_key)
  where status in ('abierta', 'vista');
create index if not exists idx_alerts_status_priority
  on public.alerts (status, priority, detected_at desc);

insert into public.alert_rules (rule_code, name, alert_type, default_priority)
values
  ('LOW_MIN_STOCK', 'Material debajo del mínimo', 'bajo_minimo', 'alta'),
  ('ZERO_STOCK', 'Material sin stock', 'sin_stock', 'critica'),
  ('OVER_MAX_STOCK', 'Material por encima del máximo', 'sobre_maximo', 'baja'),
  ('PROD_SHORTAGE', 'Faltante para producción', 'faltante_produccion', 'critica'),
  ('OVERDUE_PO', 'Orden de compra atrasada', 'oc_atrasada', 'alta'),
  ('PENDING_RECEIPT', 'Recepción pendiente', 'recepcion_pendiente', 'media'),
  ('MISSING_LOCATION', 'Material sin ubicación principal', 'sin_ubicacion', 'media'),
  ('INVENTORY_DIFF', 'Diferencia detectada en inventario', 'diferencia_inventario', 'alta'),
  ('INCOMPLETE_MATERIAL', 'Material con datos incompletos', 'datos_incompletos', 'media'),
  ('PENDING_QC', 'Inspección de calidad pendiente', 'calidad_pendiente', 'alta'),
  ('DATA_INCONSISTENCY', 'Inconsistencia de datos', 'inconsistencia_datos', 'alta')
on conflict (rule_code) do nothing;

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  import_kind text not null check (
    import_kind in ('stock', 'bom', 'minmax', 'materials', 'locations', 'suppliers')
  ),
  file_name text not null,
  status text not null default 'aplicada' check (status in ('aplicada', 'revertida')),
  total_rows integer not null default 0,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  unchanged_count integer not null default 0,
  skipped_count integer not null default 0,
  error_count integer not null default 0,
  column_mapping jsonb not null default '{}'::jsonb,
  options jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  reverted_at timestamptz,
  reverted_by uuid references public.profiles(id) on delete set null,
  revert_reason text
);

create table if not exists public.import_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.import_batches(id) on delete cascade,
  row_number integer not null,
  entity_key text not null,
  entity_id uuid,
  action text not null check (action in ('created', 'updated', 'unchanged', 'skipped', 'error', 'duplicate')),
  before_data jsonb,
  after_data jsonb,
  messages jsonb not null default '[]'::jsonb,
  reverted boolean not null default false,
  compensating_movement_id uuid references public.stock_movements(id) on delete restrict
);

create index if not exists idx_import_batch_items_batch on public.import_batch_items (batch_id);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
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

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_immutable_mutation();

-- ============================================================================
-- 9. VISTAS CONSOLIDADAS (Stock, Ubicaciones, Avance OC)
-- ============================================================================
create or replace view public.v_material_stock_summary as
select
  m.id as material_id,
  m.code,
  m.description,
  m.stock_unit,
  m.min_stock,
  m.max_stock,
  coalesce(b.physical_stock, 0)::numeric(14,4) as physical_stock,
  coalesce(b.usable_stock, 0)::numeric(14,4) as usable_stock,
  coalesce(b.quarantine_stock, 0)::numeric(14,4) as quarantine_stock,
  coalesce(b.rejected_stock, 0)::numeric(14,4) as rejected_stock,
  coalesce(r.reserved_stock, 0)::numeric(14,4) as reserved_stock,
  greatest(0, coalesce(b.usable_stock, 0) - coalesce(r.reserved_stock, 0))::numeric(14,4) as available_stock,
  coalesce(po.incoming_stock, 0)::numeric(14,4) as incoming_stock
from public.materials m
left join (
  select
    material_id,
    sum(quantity) as physical_stock,
    sum(case when stock_status = 'disponible' then quantity else 0 end) as usable_stock,
    sum(case when stock_status = 'cuarentena' then quantity else 0 end) as quarantine_stock,
    sum(case when stock_status = 'rechazado' then quantity else 0 end) as rejected_stock
  from public.inventory_balances
  group by material_id
) b on b.material_id = m.id
left join (
  select
    material_id,
    sum(greatest(0, quantity_reserved - quantity_consumed)) as reserved_stock
  from public.stock_reservations
  where status in ('activa', 'parcial')
  group by material_id
) r on r.material_id = m.id
left join (
  select
    poi.material_id,
    sum(greatest(0, poi.ordered_stock_qty - poi.received_stock_qty)) as incoming_stock
  from public.purchase_order_items poi
  join public.purchase_orders po on po.id = poi.purchase_order_id
  where po.status in ('emitida', 'parcial')
    and poi.status in ('pendiente', 'parcial')
  group by poi.material_id
) po on po.material_id = m.id;

create or replace view public.v_inventory_by_location as
select
  ib.id as balance_id,
  ib.material_id,
  m.code as material_code,
  m.description as material_description,
  m.stock_unit,
  ib.location_id,
  l.code as location_code,
  l.name as location_name,
  l.location_type,
  w.id as warehouse_id,
  w.code as warehouse_code,
  w.name as warehouse_name,
  ib.lot_id,
  ml.lot_number,
  ml.manufacturer_lot,
  ml.expiration_date,
  ib.stock_status,
  ib.quantity,
  ib.updated_at
from public.inventory_balances ib
join public.materials m on m.id = ib.material_id
join public.locations l on l.id = ib.location_id
join public.warehouses w on w.id = l.warehouse_id
left join public.material_lots ml on ml.id = ib.lot_id
where ib.quantity > 0;

create or replace view public.v_purchase_order_progress as
select
  po.id as purchase_order_id,
  po.po_number,
  po.supplier_id,
  s.code as supplier_code,
  s.name as supplier_name,
  po.status,
  po.origin,
  po.order_date,
  count(poi.id) as total_lines,
  count(poi.id) filter (where poi.status in ('pendiente', 'parcial')) as open_lines,
  min(poi.expected_date) filter (where poi.status in ('pendiente', 'parcial')) as next_expected_date,
  coalesce(sum(poi.ordered_stock_qty), 0)::numeric(14,4) as total_ordered_stock,
  coalesce(sum(poi.received_stock_qty), 0)::numeric(14,4) as total_received_stock
from public.purchase_orders po
join public.suppliers s on s.id = po.supplier_id
left join public.purchase_order_items poi on poi.purchase_order_id = po.id
group by po.id, s.code, s.name;

-- ============================================================================
-- 10. FUNCIONES TRANSACCIONALES (RPC) — ÚNICA VÍA PARA MUTAR EXISTENCIAS
-- ============================================================================

-- 10.1 Movimiento atómico individual (ingreso, egreso, ajuste, compensatorio)
create or replace function public.rpc_record_stock_movement(
  p_material_id uuid,
  p_location_id uuid,
  p_lot_id uuid,
  p_stock_status text,
  p_movement_type text,
  p_quantity_delta numeric,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_reference_code text default null,
  p_reason text default null,
  p_transfer_group_id uuid default null,
  p_reversed_movement_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_mat record;
  v_loc record;
  v_bal_id uuid;
  v_prev numeric(14,4) := 0;
  v_next numeric(14,4);
  v_mov_id uuid;
  v_other_materials integer;
begin
  if v_actor is null or not public.has_role(array['admin', 'deposito', 'calidad', 'planificador']) then
    raise exception 'No tenés permisos para registrar movimientos de stock.';
  end if;

  if p_quantity_delta = 0 then
    raise exception 'La variación de cantidad no puede ser cero.';
  end if;

  select id, category_id, requires_lot_tracking into v_mat
  from public.materials where id = p_material_id;
  if not found then
    raise exception 'Material inexistente.';
  end if;

  if v_mat.requires_lot_tracking and p_lot_id is null then
    raise exception 'Este material exige trazabilidad por lote (lot_id obligatorio).';
  end if;

  select id, allow_mixed_materials, restricted_category_id into v_loc
  from public.locations where id = p_location_id and active = true;
  if not found then
    raise exception 'Ubicación inexistente o inactiva.';
  end if;

  if p_quantity_delta > 0 then
    if v_loc.restricted_category_id is not null and v_mat.category_id is distinct from v_loc.restricted_category_id then
      raise exception 'La ubicación está restringida a otra categoría de materiales.';
    end if;

    if not v_loc.allow_mixed_materials then
      select count(distinct material_id) into v_other_materials
      from public.inventory_balances
      where location_id = p_location_id
        and quantity > 0
        and material_id <> p_material_id;
      if v_other_materials > 0 then
        raise exception 'La ubicación no admite materiales mezclados.';
      end if;
    end if;
  end if;

  select id, quantity into v_bal_id, v_prev
  from public.inventory_balances
  where material_id = p_material_id
    and location_id = p_location_id
    and lot_id is not distinct from p_lot_id
    and stock_status = p_stock_status
  for update;

  if not found then
    v_prev := 0;
  end if;

  v_next := v_prev + p_quantity_delta;
  if v_next < 0 then
    raise exception 'Stock insuficiente en la ubicación/lote (actual: %, delta: %).', v_prev, p_quantity_delta;
  end if;

  if v_bal_id is null then
    insert into public.inventory_balances (material_id, location_id, lot_id, stock_status, quantity)
    values (p_material_id, p_location_id, p_lot_id, p_stock_status, v_next);
  else
    update public.inventory_balances
    set quantity = v_next
    where id = v_bal_id;
  end if;

  insert into public.stock_movements (
    transfer_group_id, material_id, location_id, lot_id, stock_status,
    movement_type, quantity_delta, previous_balance, resulting_balance,
    reversed_movement_id, reference_type, reference_id, reference_code,
    reason, created_by
  )
  values (
    p_transfer_group_id, p_material_id, p_location_id, p_lot_id, p_stock_status,
    p_movement_type, p_quantity_delta, v_prev, v_next,
    p_reversed_movement_id, p_reference_type, p_reference_id, p_reference_code,
    p_reason, v_actor
  )
  returning id into v_mov_id;

  return v_mov_id;
end;
$$;

-- 10.2 Transferencia atómica entre ubicaciones / estados (stock total invariante)
create or replace function public.rpc_transfer_stock(
  p_material_id uuid,
  p_from_location_id uuid,
  p_to_location_id uuid,
  p_lot_id uuid,
  p_quantity numeric,
  p_from_status text default 'disponible',
  p_to_status text default 'disponible',
  p_reason text default null,
  p_reference_type text default 'transferencia',
  p_reference_id uuid default null,
  p_reference_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid := gen_random_uuid();
begin
  if p_quantity <= 0 then
    raise exception 'La cantidad a transferir debe ser mayor que cero.';
  end if;

  if p_from_location_id = p_to_location_id and p_from_status = p_to_status then
    raise exception 'El origen y el destino de la transferencia no pueden ser idénticos.';
  end if;

  perform public.rpc_record_stock_movement(
    p_material_id, p_from_location_id, p_lot_id, p_from_status,
    'transferencia_salida', -p_quantity,
    p_reference_type, p_reference_id, p_reference_code, p_reason, v_group_id, null
  );

  perform public.rpc_record_stock_movement(
    p_material_id, p_to_location_id, p_lot_id, p_to_status,
    'transferencia_entrada', p_quantity,
    p_reference_type, p_reference_id, p_reference_code, p_reason, v_group_id, null
  );

  return v_group_id;
end;
$$;

-- 10.3 Liberación o rechazo parcial de Control de Calidad
create or replace function public.rpc_record_qc_decision(
  p_inspection_id uuid,
  p_decision text,
  p_quantity numeric,
  p_destination_location_id uuid,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_qi record;
  v_group_id uuid := gen_random_uuid();
  v_event_id uuid;
  v_new_accepted numeric(14,4);
  v_new_rejected numeric(14,4);
  v_new_status text;
  v_to_status text;
  v_out_type text;
  v_in_type text;
begin
  if v_actor is null or not public.has_role(array['admin', 'calidad']) then
    raise exception 'Solo usuarios de Calidad o Admin pueden registrar decisiones de inspección.';
  end if;

  if p_decision not in ('aceptado', 'rechazado') then
    raise exception 'Decisión inválida: use aceptado o rechazado.';
  end if;

  if p_quantity <= 0 then
    raise exception 'La cantidad inspeccionada debe ser mayor que cero.';
  end if;

  select * into v_qi
  from public.quality_inspections
  where id = p_inspection_id
  for update;

  if not found then
    raise exception 'Inspección de calidad inexistente.';
  end if;

  if p_quantity > (v_qi.inspected_quantity - v_qi.accepted_quantity - v_qi.rejected_quantity) then
    raise exception 'La cantidad supera el saldo pendiente en cuarentena (%).',
      (v_qi.inspected_quantity - v_qi.accepted_quantity - v_qi.rejected_quantity);
  end if;

  if p_decision = 'aceptado' then
    v_to_status := 'disponible';
    v_out_type := 'calidad_liberacion_salida';
    v_in_type := 'calidad_liberacion_entrada';
    v_new_accepted := v_qi.accepted_quantity + p_quantity;
    v_new_rejected := v_qi.rejected_quantity;
  else
    v_to_status := 'rechazado';
    v_out_type := 'calidad_rechazo_salida';
    v_in_type := 'calidad_rechazo_entrada';
    v_new_accepted := v_qi.accepted_quantity;
    v_new_rejected := v_qi.rejected_quantity + p_quantity;
  end if;

  perform public.rpc_record_stock_movement(
    v_qi.material_id, v_qi.quarantine_location_id, v_qi.lot_id, 'cuarentena',
    v_out_type, -p_quantity,
    'quality_inspection', v_qi.id, v_qi.inspection_number, p_notes, v_group_id, null
  );

  perform public.rpc_record_stock_movement(
    v_qi.material_id, p_destination_location_id, v_qi.lot_id, v_to_status,
    v_in_type, p_quantity,
    'quality_inspection', v_qi.id, v_qi.inspection_number, p_notes, v_group_id, null
  );

  v_new_status := case
    when (v_new_accepted + v_new_rejected) >= v_qi.inspected_quantity then 'cerrada'
    else 'parcial'
  end;

  update public.quality_inspections
  set accepted_quantity = v_new_accepted,
      rejected_quantity = v_new_rejected,
      status = v_new_status
  where id = v_qi.id;

  update public.purchase_receipt_items
  set quality_status = case
    when v_new_status = 'parcial' then 'parcial'
    when v_new_accepted > 0 and v_new_rejected = 0 then 'aprobada'
    when v_new_accepted = 0 and v_new_rejected > 0 then 'rechazada'
    else 'parcial'
  end
  where id = v_qi.receipt_item_id;

  insert into public.quality_inspection_events (
    inspection_id, decision, quantity, destination_location_id,
    transfer_group_id, notes, inspector_id
  )
  values (
    v_qi.id, p_decision, p_quantity, p_destination_location_id,
    v_group_id, p_notes, v_actor
  )
  returning id into v_event_id;

  return v_event_id;
end;
$$;

-- 10.4 Motor MRP acumulativo (sin doble uso de stock ni de OC pendientes)
create or replace function public.rpc_run_mrp(p_horizon_date date default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_run_id uuid;
  v_orders_count integer := 0;
  v_suggestions_count integer := 0;
  v_po_order record;
  v_req record;
  v_pool numeric(14,4);
  v_remaining numeric(14,4);
  v_take numeric(14,4);
  v_po_line record;
  v_mat record;
  v_sup record;
  v_lead_days integer;
  v_factor numeric(14,6);
  v_unit text;
  v_min_qty numeric(14,4);
  v_purchase_qty numeric(14,4);
  v_projected numeric(14,4);
  v_need_stock numeric(14,4);
begin
  if v_actor is null or not public.has_role(array['admin', 'planificador', 'comprador']) then
    raise exception 'No tenés permisos para ejecutar el motor MRP.';
  end if;

  insert into public.mrp_runs (horizon_date, triggered_by)
  values (p_horizon_date, v_actor)
  returning id into v_run_id;

  -- Tablas temporales para asignación acumulativa dentro de la corrida
  create temporary table tmp_mrp_pool (
    material_id uuid primary key,
    free_qty numeric(14,4) not null default 0
  ) on commit drop;

  create temporary table tmp_mrp_incoming (
    poi_id uuid primary key,
    material_id uuid not null,
    expected_date date not null,
    remaining_qty numeric(14,4) not null
  ) on commit drop;

  -- Pool inicial: solo stock disponible (excluye cuarentena, rechazado y reservas activas)
  insert into tmp_mrp_pool (material_id, free_qty)
  select material_id, available_stock
  from public.v_material_stock_summary;

  -- Cola cronológica de OC abiertas
  insert into tmp_mrp_incoming (poi_id, material_id, expected_date, remaining_qty)
  select
    poi.id,
    poi.material_id,
    poi.expected_date,
    greatest(0, poi.ordered_stock_qty - poi.received_stock_qty)
  from public.purchase_order_items poi
  join public.purchase_orders po on po.id = poi.purchase_order_id
  where po.status in ('emitida', 'parcial')
    and poi.status in ('pendiente', 'parcial')
    and (poi.ordered_stock_qty - poi.received_stock_qty) > 0;

  -- Evaluar órdenes de producción por fecha requerida y prioridad
  for v_po_order in
    select id, bom_version_id, quantity, due_date
    from public.production_orders
    where status in ('planificada', 'liberada', 'en_proceso')
      and (p_horizon_date is null or due_date <= p_horizon_date)
    order by due_date asc, priority asc, created_at asc
  loop
    v_orders_count := v_orders_count + 1;

    -- Explotar BOM multinivel recursivamente y actualizar production_requirements
    for v_req in
      with recursive exploded as (
        select
          bi.material_id,
          bi.workstation_id,
          (bi.stock_quantity * v_po_order.quantity)::numeric(14,4) as req_qty,
          1 as depth
        from public.bom_items bi
        where bi.bom_version_id = v_po_order.bom_version_id
        union all
        select
          child.material_id,
          coalesce(child.workstation_id, e.workstation_id),
          (child.stock_quantity * e.req_qty)::numeric(14,4),
          e.depth + 1
        from exploded e
        join public.bom_versions bv
          on bv.assembly_material_id = e.material_id
         and bv.status = 'activa'
         and bv.is_default = true
        join public.bom_items child on child.bom_version_id = bv.id
        where e.depth < 10
      )
      select
        e.material_id,
        e.workstation_id,
        sum(e.req_qty)::numeric(14,4) as total_req
      from exploded e
      join public.materials m on m.id = e.material_id
      where m.item_kind <> 'subconjunto'
         or not exists (
           select 1 from public.bom_versions bv
           where bv.assembly_material_id = e.material_id and bv.status = 'activa' and bv.is_default = true
         )
      group by e.material_id, e.workstation_id
    loop
      -- Descontar lo ya entregado y reservado específicamente para esta OP
      select
        greatest(0, v_req.total_req - coalesce(pr.issued_quantity, 0) - coalesce(res.own_res, 0))
      into v_remaining
      from (select 1) dummy
      left join public.production_requirements pr
        on pr.production_order_id = v_po_order.id
       and pr.material_id = v_req.material_id
       and pr.workstation_id is not distinct from v_req.workstation_id
      left join (
        select sum(greatest(0, quantity_reserved - quantity_consumed)) as own_res
        from public.stock_reservations
        where production_order_id = v_po_order.id
          and material_id = v_req.material_id
          and status in ('activa', 'parcial')
      ) res on true;

      -- A) Consumir del pool disponible acumulativo
      select coalesce(free_qty, 0) into v_pool
      from tmp_mrp_pool where material_id = v_req.material_id;

      v_take := least(v_remaining, coalesce(v_pool, 0));
      if v_take > 0 then
        update tmp_mrp_pool
        set free_qty = free_qty - v_take
        where material_id = v_req.material_id;
        v_remaining := v_remaining - v_take;
      end if;

      -- B) Consumir de OC pendientes con fecha <= due_date
      if v_remaining > 0 then
        for v_po_line in
          select poi_id, remaining_qty
          from tmp_mrp_incoming
          where material_id = v_req.material_id
            and expected_date <= v_po_order.due_date
            and remaining_qty > 0
          order by expected_date asc
        loop
          exit when v_remaining <= 0;
          v_take := least(v_remaining, v_po_line.remaining_qty);
          update tmp_mrp_incoming
          set remaining_qty = remaining_qty - v_take
          where poi_id = v_po_line.poi_id;
          v_remaining := v_remaining - v_take;
        end loop;
      end if;

      -- Guardar requerimiento actualizado
      insert into public.production_requirements (
        production_order_id, material_id, workstation_id,
        required_quantity, shortage_quantity, need_date
      )
      values (
        v_po_order.id, v_req.material_id, v_req.workstation_id,
        v_req.total_req, v_remaining, v_po_order.due_date
      )
      on conflict (production_order_id, material_id, workstation_id)
      do update set
        required_quantity = excluded.required_quantity,
        shortage_quantity = excluded.shortage_quantity,
        need_date = excluded.need_date;

      -- C) Si queda faltante, generar sugerencia de origen 'produccion'
      if v_remaining > 0 then
        select * into v_mat from public.materials where id = v_req.material_id;
        select * into v_sup from public.material_suppliers
        where material_id = v_req.material_id and is_preferred = true
        limit 1;

        v_lead_days := coalesce(v_sup.lead_time_days, v_mat.lead_time_days, 0);
        v_factor := coalesce(v_sup.purchase_to_stock_factor, 1);
        v_unit := coalesce(v_sup.purchase_unit, v_mat.stock_unit);
        v_min_qty := coalesce(v_sup.min_order_qty, 0);
        v_purchase_qty := ceil(greatest(v_remaining, v_min_qty) / v_factor);

        insert into public.mrp_suggestions (
          mrp_run_id, material_id, supplier_id, demand_source, production_order_id,
          required_stock_qty, suggested_purchase_qty, purchase_unit,
          need_date, suggested_order_date
        )
        values (
          v_run_id, v_req.material_id, coalesce(v_sup.supplier_id, v_mat.default_supplier_id),
          'produccion', v_po_order.id,
          v_remaining, v_purchase_qty, v_unit,
          v_po_order.due_date, v_po_order.due_date - v_lead_days
        );
        v_suggestions_count := v_suggestions_count + 1;
      end if;
    end loop;
  end loop;

  -- Reposición de inventario por mínimos y máximos (separada de producción)
  for v_mat in
    select m.*
    from public.materials m
    where m.active = true and m.min_stock > 0
  loop
    select
      coalesce((select free_qty from tmp_mrp_pool where material_id = v_mat.id), 0)
      + coalesce((select sum(remaining_qty) from tmp_mrp_incoming where material_id = v_mat.id), 0)
    into v_projected;

    if v_projected < v_mat.min_stock then
      v_need_stock := greatest(v_mat.min_stock, v_mat.max_stock) - v_projected;
      if v_need_stock > 0 then
        select * into v_sup from public.material_suppliers
        where material_id = v_mat.id and is_preferred = true
        limit 1;

        v_lead_days := coalesce(v_sup.lead_time_days, v_mat.lead_time_days, 0);
        v_factor := coalesce(v_sup.purchase_to_stock_factor, 1);
        v_unit := coalesce(v_sup.purchase_unit, v_mat.stock_unit);
        v_min_qty := coalesce(v_sup.min_order_qty, 0);
        v_purchase_qty := ceil(greatest(v_need_stock, v_min_qty) / v_factor);

        insert into public.mrp_suggestions (
          mrp_run_id, material_id, supplier_id, demand_source, production_order_id,
          required_stock_qty, suggested_purchase_qty, purchase_unit,
          need_date, suggested_order_date
        )
        values (
          v_run_id, v_mat.id, coalesce(v_sup.supplier_id, v_mat.default_supplier_id),
          'reposicion_minmax', null,
          v_need_stock, v_purchase_qty, v_unit,
          current_date + v_lead_days, current_date
        );
        v_suggestions_count := v_suggestions_count + 1;
      end if;
    end if;
  end loop;

  update public.mrp_runs
  set orders_evaluated = v_orders_count,
      suggestions_created = v_suggestions_count
  where id = v_run_id;

  return v_run_id;
end;
$$;

-- ============================================================================
-- 11. SUPABASE STORAGE PRIVADO (material-assets)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'material-assets',
  'material-assets',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

drop policy if exists "auth_read_material_assets" on storage.objects;
create policy "auth_read_material_assets"
  on storage.objects for select to authenticated
  using (bucket_id = 'material-assets' and public.is_active_user());

drop policy if exists "auth_insert_material_assets" on storage.objects;
create policy "auth_insert_material_assets"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'material-assets'
    and public.has_role(array['admin', 'planificador', 'comprador', 'deposito', 'calidad'])
  );

drop policy if exists "auth_delete_material_assets" on storage.objects;
create policy "auth_delete_material_assets"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'material-assets'
    and public.has_role(array['admin', 'planificador'])
  );

-- ============================================================================
-- 12. ROW LEVEL SECURITY (RLS) ESTRICTA — SIN ACCESO ANÓNIMO
-- ============================================================================

-- Activar RLS en todas las tablas operativas
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'suppliers', 'warehouses', 'material_categories', 'locations',
    'materials', 'material_alt_codes', 'material_attachments', 'material_suppliers',
    'material_lots', 'inventory_balances', 'workstations', 'machines',
    'bom_versions', 'bom_items', 'purchase_orders', 'purchase_order_items',
    'purchase_receipts', 'purchase_receipt_items', 'quality_inspections',
    'quality_inspection_events', 'production_orders', 'production_requirements',
    'mrp_runs', 'mrp_suggestions', 'material_requests', 'material_request_items',
    'stock_movements', 'stock_reservations', 'inventory_counts',
    'inventory_count_items', 'alert_rules', 'alerts', 'import_batches',
    'import_batch_items', 'audit_logs'
  ]
  loop
    execute format('alter table public.%I enable row level security;', tbl);
  end loop;
end $$;

-- Perfiles: cada usuario ve el suyo; solo admin ve/edita todos
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role(array['admin']));

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles for update to authenticated
  using (public.has_role(array['admin']))
  with check (public.has_role(array['admin']));

-- Auditoría: solo admin lee; escritura únicamente desde funciones SECURITY DEFINER
drop policy if exists "audit_logs_select_admin" on public.audit_logs;
create policy "audit_logs_select_admin" on public.audit_logs for select to authenticated
  using (public.has_role(array['admin']));

-- Existencias y Kardex: solo lectura para usuarios activos; escritura EXCLUSIVA por RPC
drop policy if exists "inventory_balances_select" on public.inventory_balances;
create policy "inventory_balances_select" on public.inventory_balances for select to authenticated
  using (public.is_active_user());

drop policy if exists "stock_movements_select" on public.stock_movements;
create policy "stock_movements_select" on public.stock_movements for select to authenticated
  using (public.is_active_user());

-- Lectura general operativa para todo usuario autenticado activo
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'suppliers', 'warehouses', 'material_categories', 'locations',
    'materials', 'material_alt_codes', 'material_attachments', 'material_suppliers',
    'material_lots', 'workstations', 'machines', 'bom_versions', 'bom_items',
    'purchase_orders', 'purchase_order_items', 'purchase_receipts', 'purchase_receipt_items',
    'quality_inspections', 'quality_inspection_events', 'production_orders',
    'production_requirements', 'mrp_runs', 'mrp_suggestions', 'material_requests',
    'material_request_items', 'stock_reservations', 'inventory_counts',
    'inventory_count_items', 'alert_rules', 'alerts', 'import_batches', 'import_batch_items'
  ]
  loop
    execute format('drop policy if exists "%I_select_active" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_select_active" on public.%I for select to authenticated using (public.is_active_user());',
      tbl, tbl
    );
  end loop;
end $$;

-- Políticas de escritura por rol y dominio
-- Maestros de materiales
do $$
declare
  tbl text;
begin
  foreach tbl in array array['materials', 'material_categories', 'material_alt_codes', 'material_attachments']
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_roles" on public.%I for all to authenticated using (public.has_role(array[''admin'',''planificador'',''deposito'',''comprador''])) with check (public.has_role(array[''admin'',''planificador'',''deposito'',''comprador'']));',
      tbl, tbl
    );
  end loop;
end $$;

-- Compras y proveedores
do $$
declare
  tbl text;
begin
  foreach tbl in array array['suppliers', 'material_suppliers', 'purchase_orders', 'purchase_order_items']
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_roles" on public.%I for all to authenticated using (public.has_role(array[''admin'',''comprador''])) with check (public.has_role(array[''admin'',''comprador'']));',
      tbl, tbl
    );
  end loop;
end $$;

-- Depósito, ubicaciones, lotes, recepciones y conteos
do $$
declare
  tbl text;
begin
  foreach tbl in array array['warehouses', 'locations', 'material_lots', 'purchase_receipts', 'purchase_receipt_items', 'inventory_counts', 'inventory_count_items', 'stock_reservations']
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_roles" on public.%I for all to authenticated using (public.has_role(array[''admin'',''deposito'',''planificador''])) with check (public.has_role(array[''admin'',''deposito'',''planificador'']));',
      tbl, tbl
    );
  end loop;
end $$;

-- Calidad
do $$
declare
  tbl text;
begin
  foreach tbl in array array['quality_inspections', 'quality_inspection_events']
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_roles" on public.%I for all to authenticated using (public.has_role(array[''admin'',''calidad''])) with check (public.has_role(array[''admin'',''calidad'']));',
      tbl, tbl
    );
  end loop;
end $$;

-- Ingeniería, BOM, Producción y MRP
do $$
declare
  tbl text;
begin
  foreach tbl in array array['workstations', 'machines', 'bom_versions', 'bom_items', 'production_orders', 'production_requirements', 'mrp_runs', 'mrp_suggestions']
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_roles" on public.%I for all to authenticated using (public.has_role(array[''admin'',''planificador''])) with check (public.has_role(array[''admin'',''planificador'']));',
      tbl, tbl
    );
  end loop;
end $$;

-- Solicitudes internas: cualquier usuario activo puede solicitar; depósito/admin gestionan
drop policy if exists "material_requests_write_roles" on public.material_requests;
create policy "material_requests_write_roles" on public.material_requests for all to authenticated
  using (public.is_active_user())
  with check (public.is_active_user());

drop policy if exists "material_request_items_write_roles" on public.material_request_items;
create policy "material_request_items_write_roles" on public.material_request_items for all to authenticated
  using (public.is_active_user())
  with check (public.is_active_user());

-- Alertas e importaciones
drop policy if exists "alert_rules_write_admin" on public.alert_rules;
create policy "alert_rules_write_admin" on public.alert_rules for all to authenticated
  using (public.has_role(array['admin']))
  with check (public.has_role(array['admin']));

drop policy if exists "alerts_write_active" on public.alerts;
create policy "alerts_write_active" on public.alerts for all to authenticated
  using (public.is_active_user())
  with check (public.is_active_user());

do $$
declare
  tbl text;
begin
  foreach tbl in array array['import_batches', 'import_batch_items']
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_roles" on public.%I for all to authenticated using (public.has_role(array[''admin'',''planificador'',''deposito'',''comprador''])) with check (public.has_role(array[''admin'',''planificador'',''deposito'',''comprador'']));',
      tbl, tbl
    );
  end loop;
end $$;
