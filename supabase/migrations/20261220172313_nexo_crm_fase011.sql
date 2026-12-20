-- ============================================================
-- Nexo CRM · Fase 011 — Esquema de base de datos (Supabase/Postgres)
-- Tablas: contactos, conversaciones, mensajes, oportunidades.
-- Relaciones por UUID:
--   contactos 1 ── N conversaciones (contacto_id)
--   contactos 1 ── N oportunidades  (contacto_id)
--   conversaciones 1 ── N mensajes  (conversacion_id)
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- Contactos
-- ------------------------------------------------------------
create table public.contactos (
  id uuid primary key default gen_random_uuid(),
  nombre_completo text not null check (length(btrim(nombre_completo)) > 0),
  correo text not null check (length(btrim(correo)) > 0),
  telefono text,
  empresa text not null check (length(btrim(empresa)) > 0),
  canal_origen text not null check (canal_origen in (
    'WhatsApp', 'Instagram', 'Facebook', 'Telegram',
    'Correo electrónico', 'Sitio web', 'Referido'
  )),
  etiquetas text[] not null default '{}',
  notas text not null default '',
  fecha_registro timestamptz not null default now()
);

-- Correo único sin importar mayúsculas/minúsculas (misma regla que valida la app).
create unique index contactos_correo_unico_idx
  on public.contactos (lower(btrim(correo)));

-- ------------------------------------------------------------
-- Conversaciones (canales simulados en esta fase de la app)
-- ------------------------------------------------------------
create table public.conversaciones (
  id uuid primary key default gen_random_uuid(),
  contacto_id uuid not null references public.contactos (id) on delete cascade,
  canal text not null check (canal in (
    'WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Correo electrónico'
  )),
  estado text not null default 'abierta' check (estado in ('abierta', 'pendiente', 'resuelta')),
  prioridad text not null default 'media' check (prioridad in ('baja', 'media', 'alta')),
  etiquetas text[] not null default '{}',
  fecha_ultimo_mensaje timestamptz not null default now()
);

create index conversaciones_contacto_idx on public.conversaciones (contacto_id);
create index conversaciones_recientes_idx on public.conversaciones (fecha_ultimo_mensaje desc);

-- ------------------------------------------------------------
-- Mensajes (historial de cada conversación)
-- ------------------------------------------------------------
create table public.mensajes (
  id uuid primary key default gen_random_uuid(),
  conversacion_id uuid not null references public.conversaciones (id) on delete cascade,
  remitente text not null check (remitente in ('contacto', 'agente')),
  texto text not null check (length(btrim(texto)) > 0),
  fecha_hora timestamptz not null default now()
);

create index mensajes_conversacion_idx on public.mensajes (conversacion_id, fecha_hora);

-- La base de datos mantiene sola la fecha del último mensaje:
-- al insertar un mensaje, la conversación apunta a esa fecha.
create or replace function public.actualizar_ultimo_mensaje()
returns trigger
language plpgsql
as $$
begin
  update public.conversaciones
     set fecha_ultimo_mensaje = new.fecha_hora
   where id = new.conversacion_id;
  return new;
end;
$$;

create trigger mensajes_actualiza_conversacion
  after insert on public.mensajes
  for each row execute function public.actualizar_ultimo_mensaje();

-- ------------------------------------------------------------
-- Oportunidades comerciales (pipeline)
-- ------------------------------------------------------------
create table public.oportunidades (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(btrim(nombre)) > 0),
  contacto_id uuid not null references public.contactos (id) on delete cascade,
  valor_estimado numeric(14, 2) not null default 0 check (valor_estimado >= 0),
  etapa text not null default 'nuevo' check (etapa in (
    'nuevo', 'contactado', 'negociacion', 'ganado', 'perdido'
  )),
  notas text not null default '',
  fecha_creacion timestamptz not null default now()
);

create index oportunidades_contacto_idx on public.oportunidades (contacto_id);
create index oportunidades_etapa_idx on public.oportunidades (etapa);

-- ------------------------------------------------------------
-- Seguridad (RLS) — políticas DEMO para uso anónimo de la Fase 011
--
-- La app todavía NO tiene login, por lo que la clave pública (anon/publishable)
-- puede leer, crear y actualizar registros DEMO. NO hay política DELETE:
-- nadie puede borrar filas por la API pública.
--
-- ⚠️ ADVERTENCIA para uso real: antes de guardar datos verdaderos hay que
-- activar autenticación y cambiar estas políticas por "solo el dueño".
-- ------------------------------------------------------------
alter table public.contactos enable row level security;
alter table public.conversaciones enable row level security;
alter table public.mensajes enable row level security;
alter table public.oportunidades enable row level security;

grant select, insert, update on public.contactos to anon, authenticated;
grant select, insert, update on public.conversaciones to anon, authenticated;
grant select, insert, update on public.mensajes to anon, authenticated;
grant select, insert, update on public.oportunidades to anon, authenticated;

create policy contactos_demo_select on public.contactos
  for select to anon, authenticated using (true);
create policy contactos_demo_insert on public.contactos
  for insert to anon, authenticated with check (true);
create policy contactos_demo_update on public.contactos
  for update to anon, authenticated using (true) with check (true);

create policy conversaciones_demo_select on public.conversaciones
  for select to anon, authenticated using (true);
create policy conversaciones_demo_insert on public.conversaciones
  for insert to anon, authenticated with check (true);
create policy conversaciones_demo_update on public.conversaciones
  for update to anon, authenticated using (true) with check (true);

create policy mensajes_demo_select on public.mensajes
  for select to anon, authenticated using (true);
create policy mensajes_demo_insert on public.mensajes
  for insert to anon, authenticated with check (true);
create policy mensajes_demo_update on public.mensajes
  for update to anon, authenticated using (true) with check (true);

create policy oportunidades_demo_select on public.oportunidades
  for select to anon, authenticated using (true);
create policy oportunidades_demo_insert on public.oportunidades
  for insert to anon, authenticated with check (true);
create policy oportunidades_demo_update on public.oportunidades
  for update to anon, authenticated using (true) with check (true);
