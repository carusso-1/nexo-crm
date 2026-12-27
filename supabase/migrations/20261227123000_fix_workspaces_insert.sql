-- Fix: al insertar un workspace, PostgreSQL evalúa también la política
-- SELECT sobre la fila nueva (returning), que exige membresía inexistente.
-- Se permite SELECT al creador o a miembros (vía función), y se refuerza
-- el INSERT para que solo el propio usuario pueda crearlo.

create or replace function public.es_miembro_del_workspace_o_creador(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspaces w
     where w.id = ws and w.created_by = auth.uid()
  ) or exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = ws and wm.user_id = auth.uid()
  );
$$;

drop policy if exists workspaces_miembros_select on public.workspaces;
create policy workspaces_miembros_select on public.workspaces
  for select to authenticated using (public.es_miembro_del_workspace_o_creador(workspaces.id));

drop policy if exists workspaces_crear on public.workspaces;
create policy workspaces_crear on public.workspaces
  for insert to authenticated
  with check (created_by = auth.uid());
