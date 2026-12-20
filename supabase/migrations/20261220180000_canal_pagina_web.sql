-- Canal "Página web" para el chat widget / webhook del sitio.
-- Se recrean las restricciones CHECK de canal incluyendo el nuevo valor.

alter table public.contactos
  drop constraint if exists contactos_canal_origen_check;
alter table public.contactos
  add constraint contactos_canal_origen_check check (canal_origen in (
    'WhatsApp', 'Instagram', 'Facebook', 'Telegram',
    'Correo electrónico', 'Sitio web', 'Página web', 'Referido'
  ));

alter table public.conversaciones
  drop constraint if exists conversaciones_canal_check;
alter table public.conversaciones
  add constraint conversaciones_canal_check check (canal in (
    'WhatsApp', 'Instagram', 'Facebook', 'Telegram',
    'Correo electrónico', 'Página web'
  ));
