-- Reparación: las políticas que consultan workspace_members dentro de
-- tablas protegidas por esas mismas políticas causan recursión infinita
-- (42P17). Se centraliza la comprobación en una función SECURITY DEFINER.

create or replace function public.es_miembro_del_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = ws and wm.user_id = auth.uid()
  );
$$;

-- Recrear políticas de tablas con workspace_id usando la función.
do $$
declare
  t text;
  tablas text[] := array[
    'contactos','conversaciones','oportunidades','identidades_externas','companies',
    'deal_histories','conversation_notes','tasks','knowledge_bases',
    'knowledge_documents','knowledge_chunks','agents','agent_versions','agent_runs',
    'automation_workflows','outbound_messages','integration_connections','audit_logs'
  ];
begin
  foreach t in array tablas loop
    execute format('drop policy if exists %1$s_miembros_todo on public.%1$I', t);
    execute format($f$
      create policy %1$s_miembros_todo on public.%1$I
        for all to authenticated
        using (public.es_miembro_del_workspace(%1$I.workspace_id))
        with check (public.es_miembro_del_workspace(%1$I.workspace_id))$f$, t);
  end loop;
end $$;

-- Mensajes (deriva el workspace de su conversación)
drop policy if exists mensajes_miembros_todo on public.mensajes;
create policy mensajes_miembros_todo on public.mensajes
  for all to authenticated
  using (exists (
    select 1 from public.conversaciones c
     where c.id = mensajes.conversacion_id
       and public.es_miembro_del_workspace(c.workspace_id)
  ))
  with check (exists (
    select 1 from public.conversaciones c
     where c.id = mensajes.conversacion_id
       and public.es_miembro_del_workspace(c.workspace_id)
  ));

-- Webhook events
drop policy if exists webhook_events_miembros_select on public.webhook_events;
drop policy if exists webhook_events_miembros_insert on public.webhook_events;
create policy webhook_events_miembros_select on public.webhook_events
  for select to authenticated using (public.es_miembro_del_workspace(webhook_events.workspace_id));
create policy webhook_events_miembros_insert on public.webhook_events
  for insert to authenticated with check (public.es_miembro_del_workspace(webhook_events.workspace_id));

-- Workspaces
drop policy if exists workspaces_miembros_select on public.workspaces;
drop policy if exists workspaces_admin_update on public.workspaces;
create policy workspaces_miembros_select on public.workspaces
  for select to authenticated using (public.es_miembro_del_workspace(workspaces.id));
create policy workspaces_admin_update on public.workspaces
  for update to authenticated
  using (exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = workspaces.id and wm.user_id = auth.uid()
       and wm.rol in ('propietario', 'administrador')
  ))
  with check (exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = workspaces.id and wm.user_id = auth.uid()
       and wm.rol in ('propietario', 'administrador')
  ));

-- Membresías: la política de lectura ya no se autorreferencia
drop policy if exists members_select on public.workspace_members;
create policy members_select on public.workspace_members
  for select to authenticated using (user_id = auth.uid());
