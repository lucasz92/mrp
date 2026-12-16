-- Auth hardening and simplified application roles.
-- Run after 0001_initial_schema.sql.

alter table public.profiles
  drop constraint if exists profiles_role_check;

update public.profiles
set role = case when role in ('admin', 'operador') then role else 'consulta' end;

alter table public.profiles
  alter column role set default 'consulta',
  add constraint profiles_role_check
    check (role in ('admin', 'operador', 'consulta'));

-- A user created through Supabase Auth never becomes an administrator implicitly.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@local.invalid'),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    'consulta'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Preserve existing domain-specific checks in the v2 RPCs while mapping the
-- single operator role to the old operational role names.
create or replace function public.has_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.current_user_role() = any(allowed_roles)
    or (
      public.current_user_role() = 'operador'
      and allowed_roles && array['operador', 'planificador', 'comprador', 'deposito', 'calidad']::text[]
    ),
    false
  );
$$;

-- Do not let views owned by the migration role bypass the caller's table RLS.
alter view public.v_material_stock_summary set (security_invoker = true);
alter view public.v_inventory_by_location set (security_invoker = true);
alter view public.v_purchase_order_progress set (security_invoker = true);

-- Remove the legacy role policies and give operators write access to operational
-- data. Consulta users retain the existing active-user read policies only.
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'materials', 'material_categories', 'material_alt_codes', 'material_attachments',
    'suppliers', 'material_suppliers', 'purchase_orders', 'purchase_order_items',
    'warehouses', 'locations', 'material_lots', 'purchase_receipts',
    'purchase_receipt_items', 'inventory_counts', 'inventory_count_items',
    'stock_reservations', 'quality_inspections', 'quality_inspection_events',
    'workstations', 'machines', 'bom_versions', 'bom_items', 'production_orders',
    'production_requirements', 'mrp_runs', 'mrp_suggestions', 'material_requests',
    'material_request_items', 'alerts', 'import_batches', 'import_batch_items'
  ]
  loop
    execute format('drop policy if exists "%I_write_roles" on public.%I;', tbl, tbl);
    execute format('drop policy if exists "%I_write_admin_operator" on public.%I;', tbl, tbl);
    execute format(
      'create policy "%I_write_admin_operator" on public.%I for all to authenticated using (public.has_role(array[''admin'', ''operador''])) with check (public.has_role(array[''admin'', ''operador'']));',
      tbl, tbl
    );
  end loop;
end $$;

drop policy if exists "alert_rules_write_admin" on public.alert_rules;
create policy "alert_rules_write_admin" on public.alert_rules
  for all to authenticated
  using (public.has_role(array['admin']))
  with check (public.has_role(array['admin']));

-- Profiles are readable by their owner and administrators, but only admins can
-- change roles, activation state, or profile data.
drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using (public.has_role(array['admin']))
  with check (public.has_role(array['admin']));

create or replace function public.prevent_last_admin_removal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'admin'
     and old.active
     and (new.role <> 'admin' or not new.active)
     and not exists (
       select 1
       from public.profiles p
       where p.id <> old.id
         and p.role = 'admin'
         and p.active
     ) then
    raise exception 'No se puede desactivar o degradar al último administrador.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_last_admin on public.profiles;
create trigger trg_profiles_last_admin
  before update on public.profiles
  for each row execute function public.prevent_last_admin_removal();

create or replace function public.audit_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and (old.role is distinct from new.role or old.active is distinct from new.active) then
    insert into public.audit_logs (
      actor_id, actor_email, action, entity_type, entity_id, summary, before_data, after_data
    )
    values (
      auth.uid(),
      (select u.email from auth.users u where u.id = auth.uid()),
      'update',
      'profile',
      new.id::text,
      'Cambio de rol o estado de acceso para ' || new.email,
      jsonb_build_object('role', old.role, 'active', old.active),
      jsonb_build_object('role', new.role, 'active', new.active)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_audit on public.profiles;
create trigger trg_profiles_audit
  after update on public.profiles
  for each row execute function public.audit_profile_change();

-- Record every master-data change with the authenticated actor. This trigger is
-- SECURITY DEFINER because audit_logs intentionally has no client write policy.
create or replace function public.audit_material_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_email text;
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.updated_by := auth.uid();
  else
    new.created_by := old.created_by;
    new.updated_by := auth.uid();
    if to_jsonb(new) - 'updated_at' - 'updated_by'
       is not distinct from to_jsonb(old) - 'updated_at' - 'updated_by' then
      return new;
    end if;
  end if;

  select u.email into actor_email from auth.users u where u.id = auth.uid();

  insert into public.audit_logs (
    actor_id, actor_email, action, entity_type, entity_id, summary, before_data, after_data
  )
  values (
    auth.uid(),
    actor_email,
    lower(tg_op),
    'material',
    new.id::text,
    case when tg_op = 'INSERT'
      then 'Alta de material ' || new.code
      else 'Actualización de material ' || new.code
    end,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
    to_jsonb(new)
  );

  return new;
end;
$$;

drop trigger if exists trg_materials_audit on public.materials;
create trigger trg_materials_audit
  before insert or update on public.materials
  for each row execute function public.audit_material_change();

alter table public.import_batch_items
  add column if not exists changed_fields text[] not null default '{}';

alter table public.import_batches
  drop constraint if exists import_batches_status_check;

alter table public.import_batches
  add constraint import_batches_status_check
  check (status in ('aplicada', 'parcialmente_revertida', 'revertida'));

create or replace function public.rpc_apply_materials_import(
  p_file_name text,
  p_rows jsonb,
  p_column_mapping jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_batch_id uuid;
  v_row jsonb;
  v_ordinal bigint;
  v_row_number integer;
  v_code text;
  v_description text;
  v_stock_unit text;
  v_min_stock numeric(14,4);
  v_max_stock numeric(14,4);
  v_lead_time_days integer;
  v_notes text;
  v_active boolean;
  v_category_id uuid;
  v_supplier_id uuid;
  v_location_id uuid;
  v_material public.materials%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_changed_fields text[];
  v_seen_codes text[] := array[]::text[];
  v_action text;
  v_message text;
  v_is_new boolean;
  v_created integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_invalid integer := 0;
  v_duplicates integer := 0;
begin
  if v_actor is null or not public.is_active_user()
     or not public.has_role(array['admin', 'operador']) then
    raise exception 'Se requiere un usuario activo con rol admin u operador.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Las filas de importación deben ser un arreglo JSON.';
  end if;
  if jsonb_array_length(p_rows) > 10000 or pg_column_size(p_rows) > 10485760 then
    raise exception 'La importación excede el máximo permitido (10.000 filas o 10 MB).';
  end if;
  if nullif(btrim(p_file_name), '') is null then
    raise exception 'El nombre del archivo es obligatorio.';
  end if;

  insert into public.import_batches (
    import_kind, file_name, status, total_rows, column_mapping, created_by
  )
  values (
    'materials',
    left(btrim(p_file_name), 255),
    'aplicada',
    jsonb_array_length(p_rows),
    coalesce(p_column_mapping, '{}'::jsonb),
    v_actor
  )
  returning id into v_batch_id;

  for v_row, v_ordinal in
    select value, ordinality
    from jsonb_array_elements(p_rows) with ordinality
  loop
    v_row_number := v_ordinal::integer;
    v_code := null;
    v_changed_fields := array[]::text[];
    v_before := null;
    v_after := null;
    v_message := null;
    begin
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'La fila debe ser un objeto.';
      end if;
      if nullif(v_row->>'row_number', '') is not null then
        v_row_number := (v_row->>'row_number')::integer;
      end if;
      v_code := nullif(btrim(v_row->>'code'), '');
      if v_code is null then
        raise exception 'Falta el código del material.';
      end if;
      if length(v_code) > 100 then
        raise exception 'El código supera los 100 caracteres.';
      end if;
      if v_code = any(v_seen_codes) then
        insert into public.import_batch_items (
          batch_id, row_number, entity_key, action, messages
        )
        values (
          v_batch_id, v_row_number, v_code, 'duplicate',
          jsonb_build_array('Código duplicado en el archivo.')
        );
        v_duplicates := v_duplicates + 1;
        continue;
      end if;
      v_seen_codes := array_append(v_seen_codes, v_code);

      select * into v_material
      from public.materials
      where code = v_code
      for update;
      v_is_new := not found;
      v_before := case when v_is_new then null else to_jsonb(v_material) end;

      if not v_is_new then
        v_description := v_material.description;
        v_stock_unit := v_material.stock_unit;
        v_min_stock := v_material.min_stock;
        v_max_stock := v_material.max_stock;
        v_lead_time_days := v_material.lead_time_days;
        v_notes := v_material.notes;
        v_active := v_material.active;
        v_category_id := v_material.category_id;
        v_supplier_id := v_material.default_supplier_id;
        v_location_id := v_material.default_location_id;
      else
        v_description := nullif(btrim(v_row->>'description'), '');
        v_stock_unit := nullif(btrim(v_row->>'stock_unit'), '');
        v_min_stock := 0;
        v_max_stock := 0;
        v_lead_time_days := 0;
        v_notes := null;
        v_active := true;
        v_category_id := null;
        v_supplier_id := null;
        v_location_id := null;
        if v_description is null or v_stock_unit is null then
          raise exception 'Para dar de alta se requieren descripción y unidad.';
        end if;
      end if;

      if nullif(btrim(v_row->>'description'), '') is not null then
        v_description := btrim(v_row->>'description');
      end if;
      if nullif(btrim(v_row->>'stock_unit'), '') is not null then
        v_stock_unit := upper(btrim(v_row->>'stock_unit'));
      end if;
      if nullif(btrim(v_row->>'min_stock'), '') is not null then
        v_min_stock := (v_row->>'min_stock')::numeric(14,4);
      end if;
      if nullif(btrim(v_row->>'max_stock'), '') is not null then
        v_max_stock := (v_row->>'max_stock')::numeric(14,4);
      end if;
      if nullif(btrim(v_row->>'lead_time_days'), '') is not null then
        v_lead_time_days := (v_row->>'lead_time_days')::integer;
      end if;
      if nullif(btrim(v_row->>'notes'), '') is not null then
        v_notes := btrim(v_row->>'notes');
      end if;
      if nullif(btrim(v_row->>'active'), '') is not null then
        v_active := (v_row->>'active')::boolean;
      end if;

      if nullif(btrim(v_row->>'category_code'), '') is not null then
        select id into v_category_id from public.material_categories
        where code = btrim(v_row->>'category_code') and active;
        if v_category_id is null then
          raise exception 'No existe la categoría "%".', btrim(v_row->>'category_code');
        end if;
      end if;
      if nullif(btrim(v_row->>'supplier_code'), '') is not null then
        select id into v_supplier_id from public.suppliers
        where code = btrim(v_row->>'supplier_code') and active;
        if v_supplier_id is null then
          raise exception 'No existe el proveedor "%".', btrim(v_row->>'supplier_code');
        end if;
      end if;
      if nullif(btrim(v_row->>'location_code'), '') is not null then
        select id into v_location_id from public.locations
        where code = btrim(v_row->>'location_code') and active;
        if v_location_id is null then
          raise exception 'No existe la ubicación "%".', btrim(v_row->>'location_code');
        end if;
      end if;

      if v_min_stock < 0 or v_max_stock < 0 or v_lead_time_days < 0 then
        raise exception 'Stock mínimo/máximo y plazo no pueden ser negativos.';
      end if;
      if v_max_stock > 0 and v_max_stock < v_min_stock then
        raise exception 'El stock máximo no puede ser menor al mínimo.';
      end if;
      if not v_is_new then
        if v_description is distinct from v_material.description then
          v_changed_fields := array_append(v_changed_fields, 'description');
        end if;
        if v_stock_unit is distinct from v_material.stock_unit then
          v_changed_fields := array_append(v_changed_fields, 'stock_unit');
        end if;
        if v_min_stock is distinct from v_material.min_stock then
          v_changed_fields := array_append(v_changed_fields, 'min_stock');
        end if;
        if v_max_stock is distinct from v_material.max_stock then
          v_changed_fields := array_append(v_changed_fields, 'max_stock');
        end if;
        if v_lead_time_days is distinct from v_material.lead_time_days then
          v_changed_fields := array_append(v_changed_fields, 'lead_time_days');
        end if;
        if v_notes is distinct from v_material.notes then
          v_changed_fields := array_append(v_changed_fields, 'notes');
        end if;
        if v_active is distinct from v_material.active then
          v_changed_fields := array_append(v_changed_fields, 'active');
        end if;
        if v_category_id is distinct from v_material.category_id then
          v_changed_fields := array_append(v_changed_fields, 'category_id');
        end if;
        if v_supplier_id is distinct from v_material.default_supplier_id then
          v_changed_fields := array_append(v_changed_fields, 'default_supplier_id');
        end if;
        if v_location_id is distinct from v_material.default_location_id then
          v_changed_fields := array_append(v_changed_fields, 'default_location_id');
        end if;
      end if;

      if v_before is null then
        insert into public.materials (
          code, description, stock_unit, min_stock, max_stock, lead_time_days,
          notes, active, category_id, default_supplier_id, default_location_id,
          created_by, updated_by
        )
        values (
          v_code, v_description, v_stock_unit, v_min_stock, v_max_stock,
          v_lead_time_days, v_notes, v_active, v_category_id, v_supplier_id,
          v_location_id, v_actor, v_actor
        )
        returning * into v_material;
        v_action := 'created';
      elsif cardinality(v_changed_fields) > 0 then
        update public.materials
        set description = v_description,
            stock_unit = v_stock_unit,
            min_stock = v_min_stock,
            max_stock = v_max_stock,
            lead_time_days = v_lead_time_days,
            notes = v_notes,
            active = v_active,
            category_id = v_category_id,
            default_supplier_id = v_supplier_id,
            default_location_id = v_location_id,
            updated_by = v_actor
        where id = v_material.id
        returning * into v_material;
        v_action := 'updated';
      else
        v_action := 'unchanged';
      end if;

      v_after := to_jsonb(v_material);
      insert into public.import_batch_items (
        batch_id, row_number, entity_key, entity_id, action, before_data,
        after_data, changed_fields
      )
      values (
        v_batch_id, v_row_number, v_code, v_material.id, v_action, v_before,
        v_after, v_changed_fields
      );
      if v_action = 'created' then
        v_created := v_created + 1;
      elsif v_action = 'updated' then
        v_updated := v_updated + 1;
      else
        v_unchanged := v_unchanged + 1;
      end if;
    exception when others then
      v_invalid := v_invalid + 1;
      v_message := sqlerrm;
      insert into public.import_batch_items (
        batch_id, row_number, entity_key, action, messages
      )
      values (
        v_batch_id, v_row_number, coalesce(v_code, 'fila ' || v_row_number),
        'error', jsonb_build_array(v_message)
      );
    end;
  end loop;

  update public.import_batches
  set created_count = v_created,
      updated_count = v_updated,
      unchanged_count = v_unchanged,
      skipped_count = v_duplicates + v_invalid,
      error_count = v_invalid
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'created', v_created,
    'updated', v_updated,
    'unchanged', v_unchanged,
    'invalid', v_invalid,
    'duplicates', v_duplicates
  );
end;
$$;

create or replace function public.rpc_revert_materials_import(
  p_batch_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_batch public.import_batches%rowtype;
  v_item public.import_batch_items%rowtype;
  v_material public.materials%rowtype;
  v_current_values jsonb;
  v_field text;
  v_has_conflict boolean;
  v_reverted integer := 0;
  v_conflicts integer := 0;
begin
  if v_actor is null or not public.is_active_user()
     or not public.has_role(array['admin', 'operador']) then
    raise exception 'Se requiere un usuario activo con rol admin u operador.';
  end if;

  select * into v_batch
  from public.import_batches
  where id = p_batch_id and import_kind = 'materials'
  for update;
  if not found then
    raise exception 'No existe la importación solicitada.';
  end if;
  if v_batch.status = 'revertida' then
    raise exception 'La importación ya fue revertida.';
  end if;

  for v_item in
    select * from public.import_batch_items
    where batch_id = p_batch_id
      and action in ('created', 'updated')
      and not reverted
    order by row_number
    for update
  loop
    v_has_conflict := false;
    select * into v_material
    from public.materials
    where id = v_item.entity_id
    for update;
    if not found then
      v_conflicts := v_conflicts + 1;
      continue;
    end if;

    if v_item.action = 'created' then
      if (to_jsonb(v_material) - 'updated_at' - 'updated_by')
          is distinct from (v_item.after_data - 'updated_at' - 'updated_by')
         or exists (select 1 from public.inventory_balances where material_id = v_material.id)
         or exists (select 1 from public.bom_items where material_id = v_material.id)
         or exists (select 1 from public.purchase_order_items where material_id = v_material.id)
         or exists (select 1 from public.production_requirements where material_id = v_material.id)
         or exists (select 1 from public.material_request_items where material_id = v_material.id) then
        v_conflicts := v_conflicts + 1;
        continue;
      end if;

      update public.materials
      set active = false, updated_by = v_actor
      where id = v_material.id;
    else
      v_current_values := jsonb_build_object(
        'description', v_material.description,
        'stock_unit', v_material.stock_unit,
        'min_stock', v_material.min_stock,
        'max_stock', v_material.max_stock,
        'lead_time_days', v_material.lead_time_days,
        'notes', v_material.notes,
        'active', v_material.active,
        'category_id', v_material.category_id,
        'default_supplier_id', v_material.default_supplier_id,
        'default_location_id', v_material.default_location_id
      );
      foreach v_field in array v_item.changed_fields
      loop
        if (v_current_values -> v_field)
          is distinct from (v_item.after_data -> v_field) then
          v_conflicts := v_conflicts + 1;
          v_has_conflict := true;
          exit;
        end if;
      end loop;
      if v_has_conflict then
        continue;
      end if;

      update public.materials
      set description = case when 'description' = any(v_item.changed_fields)
            then v_item.before_data->>'description' else description end,
          stock_unit = case when 'stock_unit' = any(v_item.changed_fields)
            then v_item.before_data->>'stock_unit' else stock_unit end,
          min_stock = case when 'min_stock' = any(v_item.changed_fields)
            then (v_item.before_data->>'min_stock')::numeric(14,4) else min_stock end,
          max_stock = case when 'max_stock' = any(v_item.changed_fields)
            then (v_item.before_data->>'max_stock')::numeric(14,4) else max_stock end,
          lead_time_days = case when 'lead_time_days' = any(v_item.changed_fields)
            then (v_item.before_data->>'lead_time_days')::integer else lead_time_days end,
          notes = case when 'notes' = any(v_item.changed_fields)
            then v_item.before_data->>'notes' else notes end,
          active = case when 'active' = any(v_item.changed_fields)
            then (v_item.before_data->>'active')::boolean else active end,
          category_id = case when 'category_id' = any(v_item.changed_fields)
            then (v_item.before_data->>'category_id')::uuid else category_id end,
          default_supplier_id = case when 'default_supplier_id' = any(v_item.changed_fields)
            then (v_item.before_data->>'default_supplier_id')::uuid else default_supplier_id end,
          default_location_id = case when 'default_location_id' = any(v_item.changed_fields)
            then (v_item.before_data->>'default_location_id')::uuid else default_location_id end,
          updated_by = v_actor
      where id = v_material.id;
    end if;

    update public.import_batch_items set reverted = true where id = v_item.id;
    v_reverted := v_reverted + 1;
  end loop;

  update public.import_batches
  set status = case when v_conflicts = 0 then 'revertida' else 'parcialmente_revertida' end,
      reverted_at = timezone('utc', now()),
      reverted_by = v_actor,
      revert_reason = nullif(left(btrim(coalesce(p_reason, '')), 500), '')
  where id = p_batch_id;

  return jsonb_build_object(
    'batch_id', p_batch_id,
    'reverted', v_reverted,
    'conflicts', v_conflicts,
    'status', case when v_conflicts = 0 then 'revertida' else 'parcialmente_revertida' end
  );
end;
$$;

-- RLS is not sufficient if a role still has table/function privileges. Keep the
-- public schema unavailable to anon and expose only RLS-guarded access to auth.
revoke all on all tables in schema public from public, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all sequences in schema public from public, anon;
grant usage, select on all sequences in schema public to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

grant select on public.v_material_stock_summary to authenticated;
grant select on public.v_inventory_by_location to authenticated;
grant select on public.v_purchase_order_progress to authenticated;
