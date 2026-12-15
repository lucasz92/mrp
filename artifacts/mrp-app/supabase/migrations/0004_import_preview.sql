create or replace function public.rpc_preview_import(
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
  v_result jsonb;
begin
  begin
    v_result := public.rpc_apply_import(
      p_import_kind, p_file_name, p_rows, p_column_mapping, p_update_existing
    );
    raise exception using message = '__import_preview_rollback__';
  exception when others then
    if sqlerrm <> '__import_preview_rollback__' then
      raise;
    end if;
  end;
  return v_result;
end;
$$;

revoke all on function public.rpc_preview_import(text, text, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.rpc_preview_import(text, text, jsonb, jsonb, boolean) to authenticated;
