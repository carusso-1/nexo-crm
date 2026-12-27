-- DEMO pública acotada: la clave pública (anon) puede leer/escribir SOLO
-- el workspace demo "Comercial Nova México" (datos ficticios de la Fase 011/2.0).
-- Los demás workspaces (cuentas reales) quedan protegidos por RLS de membresía.
-- Para producción real: configurar SUPABASE_SERVICE_ROLE_KEY en el servidor
-- y eliminar estas políticas demo.

do $$
declare
  ws_demo constant uuid := '020b97b5-381f-4731-af69-904a3aaf898e';
  t text;
  tablas text[] := array[
    'contactos','conversaciones','oportunidades','identidades_externas',
    'companies','tasks','knowledge_bases','knowledge_documents','knowledge_chunks',
    'agents','agent_versions','agent_runs','automation_workflows',
    'integration_connections','deal_histories','conversation_notes'
  ];
begin
  foreach t in array tablas loop
    execute format('grant select, insert, update on public.%I to anon', t);
    execute format($f$
      create policy %1$s_demo_lectura on public.%1$I
        for select to anon using (workspace_id = %2$L::uuid)$f$, t, ws_demo);
    execute format($f$
      create policy %1$s_demo_escritura on public.%1$I
        for insert to anon with check (workspace_id = %2$L::uuid)$f$, t, ws_demo);
    execute format($f$
      create policy %1$s_demo_actualizar on public.%1$I
        for update to anon
        using (workspace_id = %2$L::uuid)
        with check (workspace_id = %2$L::uuid)$f$, t, ws_demo);
  end loop;
end $$;

-- Mensajes del workspace demo (vía su conversación)
grant select, insert, update on public.mensajes to anon;
create policy mensajes_demo_lectura on public.mensajes
  for select to anon using (exists (
    select 1 from public.conversaciones c
     where c.id = mensajes.conversacion_id
       and c.workspace_id = '020b97b5-381f-4731-af69-904a3aaf898e'
  ));
create policy mensajes_demo_escritura on public.mensajes
  for insert to anon with check (exists (
    select 1 from public.conversaciones c
     where c.id = mensajes.conversacion_id
       and c.workspace_id = '020b97b5-381f-4731-af69-904a3aaf898e'
  ));
create policy mensajes_demo_actualizar on public.mensajes
  for update to anon
  using (exists (
    select 1 from public.conversaciones c
     where c.id = mensajes.conversacion_id
       and c.workspace_id = '020b97b5-381f-4731-af69-904a3aaf898e'
  ))
  with check (exists (
    select 1 from public.conversaciones c
     where c.id = mensajes.conversacion_id
       and c.workspace_id = '020b97b5-381f-4731-af69-904a3aaf898e'
  ));
