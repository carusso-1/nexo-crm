-- Bootstrap atómico de workspace: crea el workspace y la membresía del
-- creador en una sola operación SECURITY DEFINER (auth.uid() manda).
-- Evita el problema de RETURNING+RLS al crear el primer workspace.
create or replace function public.crear_mi_workspace(nombre_ws text, empresa_ws text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ws uuid;
begin
  if uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;

  -- Si ya es miembro de algún workspace, devuelve el primero (idempotente).
  select wm.workspace_id into ws
    from public.workspace_members wm
   where wm.user_id = uid
   order by wm.fecha_creacion asc
   limit 1;
  if ws is not null then
    return ws;
  end if;

  insert into public.workspaces (nombre, empresa, created_by)
  values (coalesce(nullif(btrim(nombre_ws), ''), 'Comercial Nova México'),
          coalesce(nullif(btrim(empresa_ws), ''), coalesce(nullif(btrim(nombre_ws), ''), 'Comercial Nova México')),
          uid)
  returning id into ws;

  insert into public.workspace_members (workspace_id, user_id, rol)
  values (ws, uid, 'propietario');

  insert into public.profiles (id, email, nombre)
  values (uid, coalesce((select email from auth.users where id = uid), ''), '')
  on conflict (id) do nothing;

  return ws;
end;
$$;

grant execute on function public.crear_mi_workspace(text, text) to authenticated;
