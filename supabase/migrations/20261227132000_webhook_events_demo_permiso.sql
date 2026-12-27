-- Permiso mínimo para la idempotencia de webhooks en modo demo:
-- anon puede registrar eventos SOLO del workspace demo y leerlos ahí.
-- (Con SUPABASE_SERVICE_ROLE_KEY en Vercel ya no se usan estas políticas;
--  entonces se pueden eliminar.)
grant select, insert on public.webhook_events to anon;

create policy webhook_events_demo_select on public.webhook_events
  for select to anon
  using (workspace_id = '020b97b5-381f-4731-af69-904a3aaf898e');

create policy webhook_events_demo_insert on public.webhook_events
  for insert to anon
  with check (workspace_id = '020b97b5-381f-4731-af69-904a3aaf898e');
