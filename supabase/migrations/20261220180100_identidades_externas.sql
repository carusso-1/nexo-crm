-- Identidades externas: vincula el ID de un usuario en cada plataforma
-- (teléfono de WhatsApp, IGSID de Instagram, PSID de Facebook, chat id de
-- Telegram, visitante web, id de n8n) con UN contacto del CRM.
-- Lo usan los webhooks entrantes y el envío de respuestas salientes.

create table public.identidades_externas (
  id uuid primary key default gen_random_uuid(),
  proveedor text not null check (proveedor in (
    'WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Página web', 'n8n'
  )),
  id_externo text not null check (length(btrim(id_externo)) > 0),
  contacto_id uuid not null references public.contactos (id) on delete cascade,
  metadata jsonb not null default '{}'::jsonb,
  fecha_creacion timestamptz not null default now(),
  unique (proveedor, id_externo)
);

create index identidades_externas_contacto_idx
  on public.identidades_externas (contacto_id);

alter table public.identidades_externas enable row level security;

grant select, insert, update on public.identidades_externas to anon, authenticated;

-- Mismas políticas demo que el resto de tablas (sin DELETE por API pública).
create policy identidades_demo_select on public.identidades_externas
  for select to anon, authenticated using (true);
create policy identidades_demo_insert on public.identidades_externas
  for insert to anon, authenticated with check (true);
create policy identidades_demo_update on public.identidades_externas
  for update to anon, authenticated using (true) with check (true);
