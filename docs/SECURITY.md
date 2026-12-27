# Seguridad — NEXO CRM 2.0

## Modelo de acceso

- **Usuarios:** Supabase Auth (correo + contraseña). Cada cuenta tiene `profiles` y membresía en uno o más `workspaces` con rol (`propietario`, `administrador`, `supervisor`, `operador`, `analista`).
- **RLS por workspace:** todas las tablas operativas exigen membresía vigente. La comprobación vive en `public.es_miembro_del_workspace(uuid)` (`SECURITY DEFINER`, con `EXECUTE` para `authenticated`) para evitar recursión infinita (error 42P17) al consultar `workspace_members` dentro de políticas.
- **Bootstrap:** `public.crear_mi_workspace(text, text)` crea workspace + membresía propietario + profile de forma atómica usando `auth.uid()`; al crear el primer workspace, el `RETURNING` de PostgREST no puede depender de una membresía que aún no existe.
- **Servidor:** las funciones `api/*` usan `SUPABASE_SERVICE_ROLE_KEY` si está configurada (salta RLS, solo servidor) o la clave pública en demo. La clave publishable es pública por diseño; **la service role jamás va en el frontend ni en Git**.
- **API/MCP:** `CRM_API_KEY` (Bearer). Sin definirla, `/api/v1/*` (salvo `health`) y `/api/mcp` responden **503**: cerrado por defecto, a propósito.
- **Endpoints de UI:** `/api/agents/classify`, `/api/integrations/test` aceptan JWT de usuario **o** `CRM_API_KEY` (`api/_lib/authn.ts`).
- **Webhooks:** firma HMAC de Meta (`META_APP_SECRET`), secreto de Telegram (`TELEGRAM_WEBHOOK_SECRET`), secreto compartido de n8n. Envían **respuestas rápidas 200** tras persistir; los duplicados se ignoran por `webhook_events` + `mensajes.id_externo`.
- **Control humano en servidor:** `/api/channels/send` con `X-Origen-Automatico: 1` se bloquea si la conversación no está en modo `autonomo` (no basta el estado visual).

## Endurecimiento pendiente (antes de datos reales)

- Políticas por **rol** (hoy la membresía da CRUD completo; `administrador` debería gestionar miembros/roles y el resto no).
- Invitación de miembros por correo con token (hoy: la persona se registra y un administrador la vincula; ver Equipo).
- Proteger `/api/chat` con sesión obligatoria en producción (hoy rate-limit por IP + JWT opcional para acotar workspace).
- Confirmación de correo de Supabase Auth: mientras esté desactivada, signup con dominios tipo `.ejemplo` es rechazado por el validador y el límite de correos del proyecto demo puede bloquear registros (429). Para producción: activar confirmación con SMTP propio o invitación por administrador.
- Adjuntos: se guarda el nombre/URL del adjunto; antes de archivos reales hay que validar tipo/tamaño y servirlos desde Storage con URLs firmadas por workspace.

## Nunca

- Pegues secretos en el chat, en GitHub o en el frontend.
- Uses la clave `service_role` en el navegador.
- Desactives RLS “para que funcione” sin crear la política equivalente.
