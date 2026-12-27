-- La unicidad de correo debe ser POR WORKSPACE, no global:
-- dos empresas distintas pueden tener un contacto con el mismo correo.
drop index if exists public.contactos_correo_unico_idx;
create unique index contactos_correo_unico_ws_idx
  on public.contactos (workspace_id, lower(btrim(correo)));
