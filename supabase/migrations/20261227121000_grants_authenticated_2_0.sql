-- GRANTs para el rol authenticated en todas las tablas 2.0.
-- (La RLS sigue filtrando por workspace; sin GRANT, Postgres
--  rechaza la consulta antes de evaluar políticas.)

grant select, insert, update, delete on
  public.contactos, public.conversaciones, public.mensajes,
  public.oportunidades, public.identidades_externas, public.companies,
  public.deal_histories, public.conversation_notes, public.tasks,
  public.knowledge_bases, public.knowledge_documents, public.knowledge_chunks,
  public.agents, public.agent_versions, public.agent_runs,
  public.automation_workflows, public.outbound_messages,
  public.integration_connections, public.audit_logs
to authenticated;

grant select, insert, update on public.webhook_events to authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;

-- El servidor (service_role) ya tiene acceso total por defecto en Supabase.
