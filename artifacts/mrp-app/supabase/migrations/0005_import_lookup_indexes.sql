-- The import RPC resolves each row using lower(code). The existing unique
-- indexes on code are case-sensitive and cannot serve those predicates.
create index if not exists idx_materials_lower_code
  on public.materials (lower(code));

create index if not exists idx_workstations_lower_code
  on public.workstations (lower(code));

create index if not exists idx_machines_lower_code
  on public.machines (lower(code));
