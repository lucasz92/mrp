-- Extend guided imports to engineering structures and workstations.
alter table public.import_batches
  drop constraint if exists import_batches_import_kind_check;

alter table public.import_batches
  add constraint import_batches_import_kind_check
  check (import_kind in ('stock', 'bom', 'minmax', 'materials', 'locations', 'suppliers', 'workstations'));

create or replace function public.rpc_apply_import(
  p_import_kind text,
  p_file_name text,
  p_rows jsonb,
  p_column_mapping jsonb default '{}'::jsonb,
  p_update_existing boolean default false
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
  v_key text;
  v_description text;
  v_unit text;
  v_min numeric(14,4);
  v_max numeric(14,4);
  v_lead_time integer;
  v_notes text;
  v_active boolean;
  v_existing_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_action text;
  v_message text;
  v_field text;
  v_changed_fields text[];
  v_machine_id uuid;
  v_assembly_id uuid;
  v_component_id uuid;
  v_workstation_id uuid;
  v_bom_id uuid;
  v_version_key text;
  v_created_bom_versions text[] := array[]::text[];
  v_parent_code text;
  v_component_code text;
  v_version_code text;
  v_quantity numeric(14,4);
  v_consumption_unit text;
  v_conversion numeric(14,6);
  v_created integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_skipped integer := 0;
  v_invalid integer := 0;
  v_duplicates integer := 0;
  v_issues jsonb := '[]'::jsonb;
  v_issues_truncated boolean := false;
  v_seen_keys text[] := array[]::text[];
begin
  if v_actor is null or not public.is_active_user()
     or not public.has_role(array['admin', 'operador']) then
    raise exception 'Se requiere un usuario activo con rol admin u operador.';
  end if;
  if p_import_kind not in ('materials', 'minmax', 'workstations', 'bom') then
    raise exception 'Tipo de importación no admitido.';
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
    import_kind, file_name, status, total_rows, column_mapping, options, created_by
  )
  values (
    p_import_kind, left(btrim(p_file_name), 255), 'aplicada',
    jsonb_array_length(p_rows), coalesce(p_column_mapping, '{}'::jsonb),
    jsonb_build_object('update_existing', coalesce(p_update_existing, false)), v_actor
  )
  returning id into v_batch_id;

  for v_row, v_ordinal in
    select value, ordinality
    from jsonb_array_elements(p_rows) with ordinality
  loop
    v_row_number := v_ordinal::integer;
    v_code := null;
    v_key := null;
    v_existing_id := null;
    v_before := null;
    v_after := null;
    v_message := null;
    v_action := null;
    v_changed_fields := array[]::text[];
    begin
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'La fila debe ser un objeto.';
      end if;
      if nullif(v_row->>'row_number', '') is not null then
        v_row_number := (v_row->>'row_number')::integer;
      end if;

      if p_import_kind in ('materials', 'minmax') then
        v_code := nullif(btrim(v_row->>'code'), '');
        if v_code is null then raise exception 'Falta el código del material.'; end if;
        if length(v_code) > 100 then raise exception 'El código supera los 100 caracteres.'; end if;
        v_key := 'material:' || lower(v_code);
        if v_key = any(v_seen_keys) then
          v_action := 'duplicate';
          v_message := 'Código de material duplicado en el archivo.';
        else
          v_seen_keys := array_append(v_seen_keys, v_key);
          select id into v_existing_id from public.materials
          where lower(code) = lower(v_code) for update;
          if v_existing_id is not null then
            select to_jsonb(m) into v_before from public.materials m where id = v_existing_id;
            if not coalesce(p_update_existing, false) then
              v_action := 'skipped';
              v_message := 'El código ya existe; no se modificó el material.';
            else
              select description, stock_unit, min_stock, max_stock, lead_time_days, notes, active
              into v_description, v_unit, v_min, v_max, v_lead_time, v_notes, v_active
              from public.materials where id = v_existing_id;
              if p_import_kind = 'materials' then
                v_description := coalesce(nullif(btrim(v_row->>'description'), ''), v_description);
                v_unit := upper(coalesce(nullif(btrim(v_row->>'stock_unit'), ''), v_unit));
              end if;
              v_min := coalesce(nullif(btrim(v_row->>'min_stock'), '')::numeric, v_min);
              v_max := coalesce(nullif(btrim(v_row->>'max_stock'), '')::numeric, v_max);
              v_lead_time := coalesce(nullif(btrim(v_row->>'lead_time_days'), '')::integer, v_lead_time);
              v_notes := coalesce(nullif(btrim(v_row->>'notes'), ''), v_notes);
              v_active := coalesce(nullif(btrim(v_row->>'active'), '')::boolean, v_active);
              if v_min < 0 or v_max < 0 or v_lead_time < 0 then
                raise exception 'Mínimo, máximo y plazo no pueden ser negativos.';
              end if;
              if v_max > 0 and v_max < v_min then
                raise exception 'El stock máximo no puede ser menor al mínimo.';
              end if;
              update public.materials
              set description = v_description, stock_unit = v_unit,
                  min_stock = v_min, max_stock = v_max, lead_time_days = v_lead_time,
                  notes = v_notes, active = v_active, updated_by = v_actor
              where id = v_existing_id returning to_jsonb(materials) into v_after;
              foreach v_field in array array['description', 'stock_unit', 'min_stock', 'max_stock', 'lead_time_days', 'notes', 'active']
              loop
                if (v_before -> v_field) is distinct from (v_after -> v_field) then
                  v_changed_fields := array_append(v_changed_fields, v_field);
                end if;
              end loop;
              v_action := case when cardinality(v_changed_fields) > 0 then 'updated' else 'unchanged' end;
            end if;
          else
            if p_import_kind = 'minmax' then
              v_action := 'skipped';
              v_message := 'No existe ese material; importá primero el maestro de materiales.';
            else
              v_description := nullif(btrim(v_row->>'description'), '');
              v_unit := upper(coalesce(nullif(btrim(v_row->>'stock_unit'), ''), 'UN'));
              v_min := coalesce(nullif(btrim(v_row->>'min_stock'), '')::numeric, 0);
              v_max := coalesce(nullif(btrim(v_row->>'max_stock'), '')::numeric, 0);
              v_lead_time := coalesce(nullif(btrim(v_row->>'lead_time_days'), '')::integer, 0);
              v_notes := nullif(btrim(v_row->>'notes'), '');
              v_active := coalesce(nullif(btrim(v_row->>'active'), '')::boolean, true);
              if v_description is null then raise exception 'Para dar de alta se requiere descripción.'; end if;
              if v_min < 0 or v_max < 0 or v_lead_time < 0 then
                raise exception 'Mínimo, máximo y plazo no pueden ser negativos.';
              end if;
              if v_max > 0 and v_max < v_min then
                raise exception 'El stock máximo no puede ser menor al mínimo.';
              end if;
              insert into public.materials (
                code, description, stock_unit, min_stock, max_stock,
                lead_time_days, notes, active, created_by, updated_by
              )
              values (
                v_code, v_description, v_unit, v_min, v_max,
                v_lead_time, v_notes, v_active, v_actor, v_actor
              )
              returning id, to_jsonb(materials) into v_existing_id, v_after;
              v_action := 'created';
            end if;
          end if;
        end if;

      elsif p_import_kind = 'workstations' then
        v_code := nullif(btrim(v_row->>'code'), '');
        v_description := nullif(btrim(v_row->>'name'), '');
        if v_code is null or v_description is null then
          raise exception 'Se requieren código y nombre del puesto.';
        end if;
        if length(v_code) > 100 then raise exception 'El código supera los 100 caracteres.'; end if;
        v_key := 'workstation:' || lower(v_code);
        if v_key = any(v_seen_keys) then
          v_action := 'duplicate';
          v_message := 'Código de puesto duplicado en el archivo.';
        else
          v_seen_keys := array_append(v_seen_keys, v_key);
          select id into v_existing_id from public.workstations
          where lower(code) = lower(v_code) for update;
          if v_existing_id is not null then
            select to_jsonb(w) into v_before from public.workstations w where id = v_existing_id;
            if not coalesce(p_update_existing, false) then
              v_action := 'skipped';
              v_message := 'El código ya existe; no se modificó el puesto.';
            else
              update public.workstations
              set name = coalesce(nullif(btrim(v_row->>'name'), ''), name),
                  sector = coalesce(nullif(btrim(v_row->>'sector'), ''), sector),
                  description = coalesce(nullif(btrim(v_row->>'description'), ''), description),
                  active = coalesce(nullif(btrim(v_row->>'active'), '')::boolean, active)
              where id = v_existing_id returning to_jsonb(workstations) into v_after;
              v_action := case
                when (v_before - 'updated_at') is distinct from (v_after - 'updated_at')
                  then 'updated'
                else 'unchanged'
              end;
            end if;
          else
            insert into public.workstations (code, name, sector, description, active)
            values (
              v_code, v_description, nullif(btrim(v_row->>'sector'), ''),
              nullif(btrim(v_row->>'description'), ''),
              coalesce(nullif(btrim(v_row->>'active'), '')::boolean, true)
            )
            returning id, to_jsonb(workstations) into v_existing_id, v_after;
            v_action := 'created';
          end if;
        end if;

      else
        v_parent_code := nullif(btrim(v_row->>'machine_code'), '');
        v_code := nullif(btrim(v_row->>'assembly_code'), '');
        v_component_code := nullif(btrim(v_row->>'component_code'), '');
        v_version_code := coalesce(nullif(btrim(v_row->>'version_code'), ''), 'v1');
        if (v_parent_code is null) = (v_code is null) then
          raise exception 'Indique máquina o código de producto padre, pero no ambos.';
        end if;
        if v_component_code is null then raise exception 'Falta el código del material componente.'; end if;
        v_quantity := nullif(btrim(v_row->>'quantity'), '')::numeric(14,4);
        if v_quantity is null or v_quantity <= 0 then raise exception 'La cantidad debe ser mayor que cero.'; end if;
        v_consumption_unit := upper(coalesce(nullif(btrim(v_row->>'consumption_unit'), ''), 'UN'));
        v_conversion := coalesce(nullif(btrim(v_row->>'conversion_to_stock'), '')::numeric(14,6), 1);
        if v_conversion <= 0 then raise exception 'La conversión debe ser mayor que cero.'; end if;

        v_machine_id := null;
        v_assembly_id := null;
        if v_parent_code is not null then
          select id into v_machine_id from public.machines
          where lower(code) = lower(v_parent_code) and active;
          if v_machine_id is null then raise exception 'No existe la máquina "%".', v_parent_code; end if;
        else
          select id into v_assembly_id from public.materials
          where lower(code) = lower(v_code) and active;
          if v_assembly_id is null then raise exception 'No existe el material padre "%".', v_code; end if;
        end if;
        select id into v_component_id from public.materials
        where lower(code) = lower(v_component_code) and active;
        if v_component_id is null then raise exception 'No existe el material componente "%".', v_component_code; end if;
        v_parent_code := coalesce(v_parent_code, v_code);
        v_code := v_component_code;
        select id into v_workstation_id from public.workstations
        where lower(code) = lower(nullif(btrim(v_row->>'workstation_code'), '')) and active;
        if nullif(btrim(v_row->>'workstation_code'), '') is not null and v_workstation_id is null then
          raise exception 'No existe el puesto "%".', btrim(v_row->>'workstation_code');
        end if;
        v_key := 'bom:' || lower(v_parent_code) || ':' || lower(v_version_code) || ':'
          || coalesce(v_workstation_id::text, '-') || ':' || lower(v_component_code);
        if v_key = any(v_seen_keys) then
          v_action := 'duplicate';
          v_message := 'El componente aparece repetido para el mismo padre, versión y puesto.';
        else
          v_seen_keys := array_append(v_seen_keys, v_key);
          v_version_key := coalesce(v_machine_id::text, v_assembly_id::text)
            || ':' || lower(v_version_code);
          select id into v_bom_id from public.bom_versions
          where version_code = v_version_code
            and ((v_machine_id is not null and machine_id = v_machine_id)
              or (v_assembly_id is not null and assembly_material_id = v_assembly_id));
          if v_bom_id is null then
            insert into public.bom_versions (
              machine_id, assembly_material_id, version_code, status, is_default,
              effective_from, notes, created_by
            )
            values (
              v_machine_id, v_assembly_id, v_version_code, 'borrador', false,
              nullif(btrim(v_row->>'effective_from'), '')::date,
              nullif(btrim(v_row->>'notes'), ''), v_actor
            )
            returning id into v_bom_id;
          elsif not coalesce(p_update_existing, false)
                and not (v_version_key = any(v_created_bom_versions)) then
            v_action := 'skipped';
            v_message := 'La versión ya existe; habilitá la opción para agregarle componentes nuevos.';
          end if;
          if v_action is null then
            select id into v_existing_id from public.bom_items
            where bom_version_id = v_bom_id and material_id = v_component_id
              and workstation_id is not distinct from v_workstation_id;
            if v_existing_id is not null then
              v_action := 'skipped';
              v_message := 'El componente ya existe en esta estructura; no se modificó.';
            else
              insert into public.bom_items (
                bom_version_id, workstation_id, material_id, quantity,
                consumption_unit, conversion_to_stock, notes
              )
              values (
                v_bom_id, v_workstation_id, v_component_id, v_quantity,
                v_consumption_unit, v_conversion, nullif(btrim(v_row->>'notes'), '')
              )
              returning id, to_jsonb(bom_items) into v_existing_id, v_after;
              v_action := 'created';
              if not (v_version_key = any(v_created_bom_versions)) then
                v_created_bom_versions := array_append(v_created_bom_versions, v_version_key);
              end if;
            end if;
          end if;
        end if;
      end if;

      insert into public.import_batch_items (
        batch_id, row_number, entity_key, entity_id, action, before_data, after_data,
        changed_fields, messages
      )
      values (
        v_batch_id, v_row_number, coalesce(v_key, 'fila ' || v_row_number),
        v_existing_id, v_action, v_before, v_after, v_changed_fields,
        case when v_message is null then '[]'::jsonb else jsonb_build_array(v_message) end
      );
      if v_action in ('skipped', 'duplicate') and jsonb_array_length(v_issues) < 100 then
        v_issues := v_issues || jsonb_build_array(jsonb_build_object(
          'row_number', v_row_number, 'action', v_action, 'message', v_message
        ));
      elsif v_action in ('skipped', 'duplicate') then
        v_issues_truncated := true;
      end if;
      if v_action = 'created' then v_created := v_created + 1;
      elsif v_action = 'updated' then v_updated := v_updated + 1;
      elsif v_action = 'unchanged' then v_unchanged := v_unchanged + 1;
      elsif v_action = 'duplicate' then v_duplicates := v_duplicates + 1;
      else v_skipped := v_skipped + 1;
      end if;
    exception when others then
      v_invalid := v_invalid + 1;
      if jsonb_array_length(v_issues) < 100 then
        v_issues := v_issues || jsonb_build_array(jsonb_build_object(
          'row_number', v_row_number, 'action', 'error', 'message', sqlerrm
        ));
      else
        v_issues_truncated := true;
      end if;
      insert into public.import_batch_items (
        batch_id, row_number, entity_key, action, messages
      )
      values (
        v_batch_id, v_row_number, coalesce(v_code, 'fila ' || v_row_number),
        'error', jsonb_build_array(sqlerrm)
      );
    end;
  end loop;

  update public.import_batches
  set created_count = v_created, updated_count = v_updated,
      unchanged_count = v_unchanged, skipped_count = v_skipped + v_duplicates + v_invalid,
      error_count = v_invalid
  where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id, 'created', v_created, 'updated', v_updated,
    'unchanged', v_unchanged, 'skipped', v_skipped,
    'invalid', v_invalid, 'duplicates', v_duplicates, 'issues', v_issues,
    'issues_truncated', v_issues_truncated
  );
end;
$$;

revoke all on function public.rpc_apply_import(text, text, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.rpc_apply_import(text, text, jsonb, jsonb, boolean) to authenticated;
