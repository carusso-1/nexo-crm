# API REST y MCP — NEXO CRM

Base de producción: `https://nexo-crm-woad.vercel.app`

## Autenticación

- Todas las rutas salvo `GET /api/v1/health` exigen `Authorization: Bearer <CRM_API_KEY>`.
- Sin `CRM_API_KEY` configurada en el servidor: `503` (cerrado a propósito).
- Clave inválida o ausente: `401 { "error": { "code": "no_autorizado", ... } }`.
- Formato de respuesta OK: `{ "data": ... }`. Errores: `{ "error": { "code": "...", "message": "..." } }`.

## Endpoints

| Método y ruta | Descripción |
|---|---|
| `GET /api/v1/health` | Pública. `{ ok, servicio, version }` |
| `GET /api/v1/metrics` | Indicadores (contactos, conversaciones por estado, oportunidades activas y valor, pipeline por etapa) |
| `GET /api/v1/contactos?busqueda=&canal=&limite=` | Buscar contactos |
| `POST /api/v1/contactos` | Crear `{ nombreCompleto, correo, empresa, canalOrigen, telefono?, etiquetas?, notas?, responsable? }` → `201` |
| `GET /api/v1/contactos/:id` | Un contacto |
| `PATCH /api/v1/contactos/:id` | Actualizar campos permitidos |
| `GET /api/v1/conversaciones?estado=&canal=&limite=` | Listar (con mensajes) |
| `POST /api/v1/conversaciones` | Crear `{ contactoId, canal, prioridad?, mensaje? }` |
| `GET /api/v1/conversaciones/:id` | Una conversación con historial |
| `PATCH /api/v1/conversaciones/:id` | `{ estado?, prioridad?, modoControl?, categoria?, resumenIa?, etiquetas?, agenteResponsable? }` |
| `POST /api/v1/conversaciones/:id/mensajes` | `{ texto }` mensaje del agente → despacha evento a n8n |
| `GET /api/v1/oportunidades?etapa=` | Listar |
| `POST /api/v1/oportunidades` | Crear `{ nombre, contactoId, valorEstimado, etapa?, probabilidad?, moneda?, fechaCierre?, responsable?, producto?, motivoPerdida?, notas? }` |
| `GET /api/v1/oportunidades/:id` | Una oportunidad |
| `PATCH /api/v1/oportunidades/:id` | Actualizar (incl. cambio de etapa) |
| `GET /api/v1/tareas?estado=` | Listar tareas |
| `POST /api/v1/tareas` | Crear `{ titulo, descripcion?, contactoId?, prioridad?, asignadoNombre?, fechaVencimiento? }` |
| `GET /api/v1/tareas/:id` · `PATCH /api/v1/tareas/:id` | Ver / actualizar (estado, prioridad…) |

Etapas válidas: `nuevo, contactado, calificado, cotizacion, negociacion, ganado, perdido`.
Estados válidos: `abierta, pendiente, resuelta, pospuesta`.
Correo duplicado en el mismo workspace: `409` con código `duplicado`.

## MCP

- **Remoto (HTTP JSON-RPC):** `POST /api/mcp` con la misma clave Bearer.
  Métodos: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read` (`crm://metricas`), `prompts/list`.
  Herramientas: `crm_resumen`, `crm_buscar_contactos`, `crm_obtener_contacto`, `crm_crear_contacto`, `crm_actualizar_contacto`, `crm_listar_conversaciones`, `crm_obtener_conversacion`, `crm_responder_conversacion`, `crm_actualizar_conversacion`, `crm_listar_oportunidades`, `crm_crear_oportunidad`, `crm_cambiar_etapa_oportunidad`, `crm_listar_tareas`, `crm_crear_tarea`.
- **Local (stdio):** `npm run mcp` (`mcp-server/server.mjs`), puente hacia el remoto para Claude Desktop/Code y otros clientes MCP.
  Ejemplo de configuración: `mcp-server/EXAMPLE.mcp.json`.

## Endpoints internos (sesión de usuario o clave API)

| Ruta | Uso |
|---|---|
| `GET /api/integrations/status` | Solo booleanos de configuración (sin secretos) |
| `POST /api/integrations/test` `{ canal }` | Verifica contra el proveedor real |
| `POST /api/agents/classify` `{ mensaje, conversacionId? }` | Clasificación estructurada validada |
| `POST /api/chat` `{ mensaje, proveedor? }` | Chatbot acotado al CRM |
| `POST /api/channels/send` `{ conversacionId, texto }` | Entrega saliente por canal + bloqueo de modo humano/autónomo |
