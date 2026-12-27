-- ============================================================
-- NEXO CRM 2.0 — Fase 1: Auth, workspaces y operación
-- Aislamiento por workspace con RLS. Reemplaza las políticas
-- demo anónimas de la Fase 011 (el servidor usa service_role).
-- ============================================================

create extension if not exists pgcrypto;
create extension if not exists vector;

-- ------------------------------------------------------------
-- Workspaces, perfiles y membresías
-- ------------------------------------------------------------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  empresa text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  fecha_creacion timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  nombre text not null default '',
  rol_global text not null default 'operador'
    check (rol_global in ('propietario', 'administrador', 'supervisor', 'operador', 'analista')),
  fecha_creacion timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rol text not null default 'operador'
    check (rol in ('propietario', 'administrador', 'supervisor', 'operador', 'analista')),
  fecha_creacion timestamptz not null default now(),
  unique (workspace_id, user_id)
);

-- Workspace demo inicial: adopta los datos existentes de la Fase 011.
insert into public.workspaces (nombre, empresa)
values ('Comercial Nova México', 'Comercial Nova México');

-- ------------------------------------------------------------
-- Empresas
-- ------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) > 0),
  industria text not null default '',
  sitio_web text not null default '',
  telefono text not null default '',
  correo text not null default '',
  direccion text not null default '',
  notas text not null default '',
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now()
);
create unique index companies_workspace_nombre_idx
  on public.companies (workspace_id, lower(btrim(nombre)));

-- ------------------------------------------------------------
-- Columnas nuevas en tablas existentes
-- ------------------------------------------------------------
alter table public.contactos
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade,
  add column if not exists empresa_id uuid references public.companies (id) on delete set null,
  add column if not exists campos_personalizados jsonb not null default '{}'::jsonb,
  add column if not exists responsable text not null default '';

alter table public.conversaciones
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade,
  add column if not exists modo_control text not null default 'copiloto'
    check (modo_control in ('humano', 'copiloto', 'autonomo')),
  add column if not exists categoria text
    check (categoria in ('Ventas', 'Soporte', 'Facturación', 'Quejas', 'Información general', 'Urgencias', 'Otros')),
  add column if not exists resumen_ia text not null default '',
  add column if not exists agente_responsable text not null default '',
  add column if not exists asignado_a uuid references public.profiles (id) on delete set null,
  add column if not exists pospuesta_hasta timestamptz;

alter table public.conversaciones
  drop constraint if exists conversaciones_estado_check;
alter table public.conversaciones
  add constraint conversaciones_estado_check
  check (estado in ('abierta', 'pendiente', 'resuelta', 'pospuesta'));

alter table public.mensajes
  add column if not exists origen text not null default 'humano'
    check (origen in ('humano', 'ia', 'sistema')),
  add column if not exists estado text not null default 'enviado'
    check (estado in ('enviado', 'borrador', 'descartado')),
  add column if not exists id_externo text,
  add column if not exists adjunto_url text not null default '',
  add column if not exists adjunto_nombre text not null default '';

create unique index mensajes_id_externo_unico_idx
  on public.mensajes (conversacion_id, id_externo)
  where id_externo is not null;

alter table public.oportunidades
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade,
  add column if not exists probabilidad integer not null default 10 check (probabilidad between 0 and 100),
  add column if not exists moneda text not null default 'MXN',
  add column if not exists fecha_cierre date,
  add column if not exists responsable text not null default '',
  add column if not exists producto text not null default '',
  add column if not exists motivo_perdida text not null default '';

alter table public.oportunidades
  drop constraint if exists oportunidades_etapa_check;
alter table public.oportunidades
  add constraint oportunidades_etapa_check check (etapa in (
    'nuevo', 'contactado', 'calificado', 'cotizacion', 'negociacion', 'ganado', 'perdido'
  ));

alter table public.identidades_externas
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;

-- Backfill: todo lo existente va al workspace demo.
do $$
declare
  ws uuid;
begin
  select id into ws from public.workspaces order by fecha_creacion asc limit 1;
  update public.contactos set workspace_id = ws where workspace_id is null;
  update public.conversaciones set workspace_id = ws where workspace_id is null;
  update public.oportunidades set workspace_id = ws where workspace_id is null;
  update public.identidades_externas ie
     set workspace_id = c.workspace_id
    from public.contactos c
   where c.id = ie.contacto_id and ie.workspace_id is null;
  update public.identidades_externas set workspace_id = ws where workspace_id is null;
end $$;

alter table public.contactos alter column workspace_id set not null;
alter table public.conversaciones alter column workspace_id set not null;
alter table public.oportunidades alter column workspace_id set not null;
alter table public.identidades_externas alter column workspace_id set not null;

create index contactos_workspace_idx on public.contactos (workspace_id);
create index conversaciones_workspace_idx on public.conversaciones (workspace_id);
create index oportunidades_workspace_idx on public.oportunidades (workspace_id);
create index identidades_workspace_idx on public.identidades_externas (workspace_id);
create index companies_workspace_idx on public.companies (workspace_id);

-- ------------------------------------------------------------
-- Historial de cambios de etapa, notas privadas y tareas
-- ------------------------------------------------------------
create table public.deal_histories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  oportunidad_id uuid not null references public.oportunidades (id) on delete cascade,
  etapa_anterior text not null default '',
  etapa_nueva text not null default '',
  nota text not null default '',
  autor uuid references public.profiles (id) on delete set null,
  fecha timestamptz not null default now()
);

create table public.conversation_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  conversacion_id uuid not null references public.conversaciones (id) on delete cascade,
  autor uuid references public.profiles (id) on delete set null,
  autor_nombre text not null default '',
  contenido text not null check (length(btrim(contenido)) > 0),
  fecha timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) > 0),
  descripcion text not null default '',
  contacto_id uuid references public.contactos (id) on delete cascade,
  oportunidad_id uuid references public.oportunidades (id) on delete cascade,
  conversacion_id uuid references public.conversaciones (id) on delete cascade,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'en_progreso', 'completada', 'cancelada')),
  prioridad text not null default 'media' check (prioridad in ('baja', 'media', 'alta')),
  asignado_a uuid references public.profiles (id) on delete set null,
  asignado_nombre text not null default '',
  fecha_vencimiento timestamptz,
  fecha_creacion timestamptz not null default now(),
  fecha_completada timestamptz
);

create index tasks_workspace_idx on public.tasks (workspace_id);
create index tasks_contacto_idx on public.tasks (contacto_id);

-- ------------------------------------------------------------
-- Base de conocimiento (Knowledge Hub) + pgvector listo
-- ------------------------------------------------------------
create table public.knowledge_bases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  nombre text not null,
  descripcion text not null default '',
  activa boolean not null default true,
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now()
);

create table public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  base_id uuid not null references public.knowledge_bases (id) on delete cascade,
  titulo text not null,
  tipo text not null default 'texto' check (tipo in ('texto', 'pdf', 'enlace', 'faq')),
  contenido text not null default '',
  fuente text not null default '',
  fecha_creacion timestamptz not null default now()
);

create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  base_id uuid not null references public.knowledge_bases (id) on delete cascade,
  documento_id uuid not null references public.knowledge_documents (id) on delete cascade,
  orden integer not null default 0,
  contenido text not null,
  embedding vector(1536),
  fecha_creacion timestamptz not null default now()
);

create index knowledge_chunks_busqueda_idx on public.knowledge_chunks (workspace_id);

-- ------------------------------------------------------------
-- Agentes de IA, versiones y registro de ejecuciones
-- ------------------------------------------------------------
create table public.agents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  nombre text not null,
  descripcion text not null default '',
  objetivo text not null default '',
  instrucciones text not null default '',
  proveedor text not null default 'local'
    check (proveedor in ('openrouter', 'openai', 'anthropic', 'meta', 'local')),
  modelo text not null default '',
  herramientas text[] not null default '{}',
  canales text[] not null default '{}',
  base_conocimiento_id uuid references public.knowledge_bases (id) on delete set null,
  limite_pasos integer not null default 5 check (limite_pasos between 1 and 25),
  presupuesto_mensual numeric(12, 2),
  reglas_escalamiento text not null default '',
  estado text not null default 'activo' check (estado in ('activo', 'inactivo', 'borrador')),
  version integer not null default 1,
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now()
);

create table public.agent_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agente_id uuid not null references public.agents (id) on delete cascade,
  version integer not null,
  snapshot jsonb not null default '{}'::jsonb,
  autor uuid references public.profiles (id) on delete set null,
  fecha timestamptz not null default now(),
  unique (agente_id, version)
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agente_id uuid references public.agents (id) on delete set null,
  proveedor text not null default 'local',
  modelo text not null default '',
  evento text not null default 'chat',
  estado text not null default 'ok' check (estado in ('ok', 'error', 'local', 'bloqueado_presupuesto')),
  tokens_entrada integer,
  tokens_salida integer,
  costo_reportado numeric(14, 6),
  duracion_ms integer,
  detalle jsonb not null default '{}'::jsonb,
  fecha timestamptz not null default now()
);

create index agent_runs_workspace_idx on public.agent_runs (workspace_id, fecha desc);

-- ------------------------------------------------------------
-- Automatizaciones, eventos idempotentes, salida y auditoría
-- ------------------------------------------------------------
create table public.automation_workflows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  nombre text not null,
  descripcion text not null default '',
  disparador text not null default '',
  estado text not null default 'inactivo' check (estado in ('activo', 'inactivo', 'error')),
  url_webhook_n8n text not null default '',
  configuracion jsonb not null default '{}'::jsonb,
  ultima_ejecucion timestamptz,
  ultimo_error text not null default '',
  fecha_creacion timestamptz not null default now()
);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  proveedor text not null,
  clave_evento text not null,
  tipo text not null default '',
  payload jsonb not null default '{}'::jsonb,
  procesado boolean not null default false,
  error text not null default '',
  fecha timestamptz not null default now(),
  unique (proveedor, clave_evento)
);

create table public.outbound_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  conversacion_id uuid not null references public.conversaciones (id) on delete cascade,
  canal text not null default '',
  texto text not null default '',
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'enviado', 'fallido', 'descartado')),
  proveedor_respuesta jsonb not null default '{}'::jsonb,
  intentos integer not null default 0,
  fecha timestamptz not null default now()
);

create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  proveedor text not null,
  estado text not null default 'no_configurada'
    check (estado in ('no_configurada', 'en_configuracion', 'modo_prueba', 'conectada', 'error', 'deshabilitada')),
  configuracion jsonb not null default '{}'::jsonb,
  ultima_verificacion timestamptz,
  ultimo_error text not null default '',
  fecha_actualizacion timestamptz not null default now(),
  unique (workspace_id, proveedor)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  usuario_id uuid references public.profiles (id) on delete set null,
  usuario_email text not null default '',
  accion text not null,
  entidad text not null default '',
  entidad_id text not null default '',
  detalle jsonb not null default '{}'::jsonb,
  fecha timestamptz not null default now()
);

create index audit_logs_workspace_idx on public.audit_logs (workspace_id, fecha desc);

-- ------------------------------------------------------------
-- RLS: miembros autenticados del workspace (fin de políticas demo)
-- ------------------------------------------------------------
-- Tablas base con workspace_id propio
do $$
declare
  t text;
  suf text;
  tablas text[] := array[
    'contactos','conversaciones','oportunidades','identidades_externas','companies',
    'deal_histories','conversation_notes','tasks','knowledge_bases',
    'knowledge_documents','knowledge_chunks','agents','agent_versions','agent_runs',
    'automation_workflows','outbound_messages','integration_connections','audit_logs'
  ];
begin
  foreach t in array tablas loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    foreach suf in array array['select','insert','update','delete'] loop
      execute format('drop policy if exists %1$s_demo_%2$s on public.%3$I', t, suf, t);
    end loop;
    execute format($f$
      create policy %1$s_miembros_todo on public.%1$I
        for all to authenticated
        using (exists (
          select 1 from public.workspace_members wm
           where wm.workspace_id = %1$I.workspace_id and wm.user_id = auth.uid()
        ))
        with check (exists (
          select 1 from public.workspace_members wm
           where wm.workspace_id = %1$I.workspace_id and wm.user_id = auth.uid()
        ))$f$, t);
  end loop;
end $$;

-- Mensajes: el workspace se deriva de su conversación
alter table public.mensajes enable row level security;
revoke all on public.mensajes from anon;
grant select, insert, update, delete on public.mensajes to authenticated;
drop policy if exists mensajes_demo_select on public.mensajes;
drop policy if exists mensajes_demo_insert on public.mensajes;
drop policy if exists mensajes_demo_update on public.mensajes;
create policy mensajes_miembros_todo on public.mensajes
  for all to authenticated
  using (exists (
    select 1 from public.conversaciones c
    join public.workspace_members wm on wm.workspace_id = c.workspace_id
    where c.id = mensajes.conversacion_id and wm.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.conversaciones c
    join public.workspace_members wm on wm.workspace_id = c.workspace_id
    where c.id = mensajes.conversacion_id and wm.user_id = auth.uid()
  ));

-- Webhook events: solo servidor (service_role); lectura para miembros
alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from anon;
grant select, insert, update on public.webhook_events to authenticated;
create policy webhook_events_miembros_select on public.webhook_events
  for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = webhook_events.workspace_id and wm.user_id = auth.uid()
  ));
create policy webhook_events_miembros_insert on public.webhook_events
  for insert to authenticated
  with check (exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = webhook_events.workspace_id and wm.user_id = auth.uid()
  ));

-- Workspaces / perfiles / membresías
alter table public.workspaces enable row level security;
alter table public.profiles enable row level security;
alter table public.workspace_members enable row level security;
revoke all on public.workspaces, public.profiles, public.workspace_members from anon;
grant select, insert, update, delete on public.workspaces to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;

create policy workspaces_miembros_select on public.workspaces
  for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
     where wm.workspace_id = workspaces.id and wm.user_id = auth.uid()
  ));
create policy workspaces_crear on public.workspaces
  for insert to authenticated
  with check (created_by = auth.uid());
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

create policy profiles_propio_select on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_propio_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_propio_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy members_select on public.workspace_members
  for select to authenticated
  using (user_id = auth.uid() or exists (
    select 1 from public.workspace_members wm2
     where wm2.workspace_id = workspace_members.workspace_id and wm2.user_id = auth.uid()
  ));
-- Alta propia (bootstrap/reclamo del workspace demo) y gestión demo:
-- endurecer en producción con invitación por propietario (ver docs/SECURITY.md).
create policy members_insert_propio on public.workspace_members
  for insert to authenticated with check (user_id = auth.uid());
create policy members_update on public.workspace_members
  for update to authenticated using (true) with check (true);
create policy members_delete on public.workspace_members
  for delete to authenticated using (user_id = auth.uid());
