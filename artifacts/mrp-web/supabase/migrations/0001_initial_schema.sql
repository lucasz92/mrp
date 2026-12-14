-- ============================================================================
-- Sistema Integrado de Gestión de Materiales, Inventario, Compras y MRP
-- Esquema inicial para Supabase (PostgreSQL)
-- Todos los módulos comparten el maestro único: public.materials
-- ============================================================================

create extension if not exists "pgcrypto";

-- Función auxiliar para actualizar updated_at automáticamente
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
-- 1. PERFILES DE USUARIO (vinculado a auth.users de Supabase Auth)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'operador' check (role in ('admin', 'planificador', 'comprador', 'deposito', 'operador')),
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Crear perfil automáticamente al registrarse un usuario en Supabase Auth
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
-- 2. UBICACIONES FÍSICAS DE DEPÓSITO
-- ============================================================================
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  warehouse text not null default 'Depósito Principal',
  zone text,
  aisle text,
  rack text,
  level text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_locations_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. MAESTRO ÚNICO DE MATERIALES
-- ============================================================================
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null,
  unit text not null default 'UN',
  category text,
  stock numeric(14, 4) not null default 0,
  min_stock numeric(14, 4) not null default 0 check (min_stock >= 0),
  max_stock numeric(14, 4) not null default 0 check (max_stock >= 0),
  lead_time_days integer not null default 0 check (lead_time_days >= 0),
  supplier text,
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
create index if not exists idx_materials_category on public.materials (category);
create index if not exists idx_materials_supplier on public.materials (supplier);
create index if not exists idx_materials_active on public.materials (active);

create trigger trg_materials_updated_at
  before update on public.materials
  for each row execute function public.set_updated_at();

-- Stock desglosado por ubicación física (opcionalmente complementa stock consolidado)
create table if not exists public.material_locations (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  quantity numeric(14, 4) not null default 0,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (material_id, location_id)
);

create trigger trg_material_locations_updated_at
  before update on public.material_locations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. PUESTOS DE TRABAJO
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

-- ============================================================================
-- 5. MÁQUINAS Y ESTRUCTURAS (BOM)
-- ============================================================================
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

create table if not exists public.bom_items (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  workstation_id uuid references public.workstations(id) on delete set null,
  workstation_label text not null default '',
  material_id uuid not null references public.materials(id) on delete restrict,
  quantity numeric(14, 4) not null check (quantity > 0),
  unit text not null default 'UN',
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (machine_id, workstation_label, material_id)
);

create index if not exists idx_bom_items_machine on public.bom_items (machine_id);
create index if not exists idx_bom_items_material on public.bom_items (material_id);
create index if not exists idx_bom_items_workstation on public.bom_items (workstation_id);

create trigger trg_bom_items_updated_at
  before update on public.bom_items
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. MOVIMIENTOS DE STOCK (KARDEX INMUTABLE)
-- ============================================================================
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid references public.locations(id) on delete set null,
  movement_type text not null check (
    movement_type in (
      'ingreso',
      'egreso',
      'ajuste_positivo',
      'ajuste_negativo',
      'recepcion_oc',
      'consumo_produccion',
      'importacion_excel',
      'transferencia'
    )
  ),
  quantity_delta numeric(14, 4) not null,
  previous_stock numeric(14, 4) not null,
  resulting_stock numeric(14, 4) not null,
  reference_type text,
  reference_id uuid,
  reference_code text,
  reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_stock_movements_material on public.stock_movements (material_id, created_at desc);
create index if not exists idx_stock_movements_created_at on public.stock_movements (created_at desc);

-- ============================================================================
-- 7. PLANIFICACIÓN DE PRODUCCIÓN
-- ============================================================================
create table if not exists public.production_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  machine_id uuid not null references public.machines(id) on delete restrict,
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

-- ============================================================================
-- 8. COMPRAS Y ÓRDENES DE COMPRA + RECEPCIONES
-- ============================================================================
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text,
  material_id uuid not null references public.materials(id) on delete restrict,
  supplier text,
  quantity numeric(14, 4) not null check (quantity > 0),
  received_quantity numeric(14, 4) not null default 0 check (received_quantity >= 0),
  expected_date date,
  status text not null default 'Pendiente' check (
    status in ('Sugerida', 'Pendiente', 'Parcial', 'Recibida', 'Cancelada')
  ),
  origin text not null default 'Manual' check (
    origin in ('Manual', 'MRP', 'Reposicion')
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
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  material_id uuid not null references public.materials(id) on delete restrict,
  location_id uuid references public.locations(id) on delete set null,
  quantity numeric(14, 4) not null check (quantity > 0),
  receipt_date date not null default current_date,
  document_number text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_purchase_receipts_date on public.purchase_receipts (receipt_date desc);
create index if not exists idx_purchase_receipts_material on public.purchase_receipts (material_id);

-- ============================================================================
-- 9. IMPORTACIONES EXCEL Y AUDITORÍA
-- ============================================================================
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  import_kind text not null check (import_kind in ('stock', 'bom', 'minmax', 'materials')),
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
  action text not null check (action in ('created', 'updated', 'unchanged', 'skipped', 'error')),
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
-- 10. ROW LEVEL SECURITY (RLS) PARA SUPABASE AUTH
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.locations enable row level security;
alter table public.materials enable row level security;
alter table public.material_locations enable row level security;
alter table public.workstations enable row level security;
alter table public.machines enable row level security;
alter table public.bom_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.production_orders enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_batch_items enable row level security;
alter table public.audit_logs enable row level security;

-- Políticas base para usuarios autenticados (pueden refinarse por rol en etapas siguientes)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'locations',
    'materials',
    'material_locations',
    'workstations',
    'machines',
    'bom_items',
    'stock_movements',
    'production_orders',
    'purchase_orders',
    'purchase_receipts',
    'import_batches',
    'import_batch_items',
    'audit_logs'
  ]
  loop
    execute format(
      'drop policy if exists "authenticated_all_%I" on public.%I;',
      tbl, tbl
    );
    execute format(
      'create policy "authenticated_all_%I" on public.%I for all to authenticated using (true) with check (true);',
      tbl, tbl
    );
  end loop;
end $$;
