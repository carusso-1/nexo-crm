# Arquitectura — NEXO CRM 2.0 AI Operations Hub

## Capas

```
┌──────────────────────────────┐   ┌──────────────────────────────┐
│  Frontend (Vite + React SPA) │   │  Clientes externos            │
│  src/modules/* (14 vistas)   │◄──│  n8n, MCP stdio, scripts      │
│  src/hooks/useCRMStore.ts    │   └──────────────┬───────────────┘
└──────────────┬───────────────┘                  │ REST / MCP / webhooks
               │ Supabase JS (JWT)                ▼
               │                       ┌──────────────────────────────┐
               ▼                       │  Servidor (Vercel Functions)  │
┌──────────────────────────────┐       │  api/*  (ESM, _lib/)          │
│  Supabase (Postgres + Auth)  │◄──────│  crmServer · chatCore · meta  │
│  23 tablas · RLS por workspace│       │  authn · n8n · http           │
│  pgvector · Realtime          │       └──────────────┬───────────────┘
└──────────────────────────────┘                      │
               ▲                                      ▼
               └──────── Webhooks (Telegram/Meta/Web) ── proveedores IA (OpenRouter/OpenAI/Anthropic/Meta)
```

## Decisiones (y por qué NO se migró a Next.js)

El brief permite conservar el stack si es adecuado. El proyecto ya era Vite+React+TS con funciones serverless en Vercel; migrar a Next.js rompería el despliegue validado y el historial sin beneficio funcional en esta etapa. La separación pedida sí se implementó:

- **Interfaz:** `src/modules/` (Dashboard, Contacts, Conversations, Pipeline, Companies, Tasks, Agents, Knowledge, Automations, Integrations, Chatbot, Analytics, Team, Settings).
- **Servicios de negocio (servidor):** `api/_lib/crmServer.ts` (CRUD + workspace + idempotencia), `chatCore.ts` (contexto acotado + proveedores IA), `meta.ts`/`metaWebhook.ts` (adaptadores Meta), `n8n.ts`.
- **Persistencia:** Supabase Postgres; el cliente usa JWT + RLS por workspace; el servidor usa `SUPABASE_SERVICE_ROLE_KEY` si está configurada (solo servidor) o la clave pública en demo.
- **Adaptadores de canales:** `api/webhooks/*` (entrada) + `api/channels/send.ts` (salida, con bloqueo de modo humano/autónomo en servidor).
- **Motor de agentes:** hoy hay dos capacidades reales y acotadas —clasificador estructurado (`api/agents/classify.ts`) y chatbot/copiloto (`api/chat.ts`)— con registro en `agent_runs`. La orquestación multi-agente completa es Fase 5 (ver STATUS.md); los agentes preset existen como configuración editable, no como ficción operativa.
- **Seguridad:** `api/_lib/authn.ts` (JWT o `CRM_API_KEY`), RLS con función `SECURITY DEFINER` anti-recursión, secretos solo en variables de Vercel.

## Flujo de un mensaje entrante

1. Llega el webhook (Telegram/Meta/Web/n8n) → verificación de firma/secreto.
2. Idempotencia: `webhook_events` (proveedor+clave) y `mensajes.id_externo` único por conversación.
3. Se resuelve/crea contacto + identidad externa y la conversación (persiste ANTES de automatizaciones).
4. Se registra el mensaje y se despacha el evento a n8n (si está configurado).
5. El equipo ve el mensaje por Realtime; el clasificador puede etiquetar; el modo de control decide quién responde.

## Modelo de datos (23 tablas)

Núcleo: `workspaces`, `profiles`, `workspace_members`, `contactos`, `companies`, `identidades_externas`, `conversaciones`, `mensajes`, `oportunidades`, `deal_histories`, `conversation_notes`, `tasks`.
IA/conocimiento: `agents`, `agent_versions`, `agent_runs`, `knowledge_bases`, `knowledge_documents`, `knowledge_chunks` (con `embedding vector(1536)` listo).
Operación: `automation_workflows`, `webhook_events`, `outbound_messages`, `integration_connections`, `audit_logs`.

## Límites honestos de esta arquitectura

- SPA sin SSR: el SEO no importa (app interna); el routing es por estado + `?vista=`.
- RAG actual: recuperación léxica por fragmentos (sin embeddings generados hasta configurar proveedor de embeddings).
- Sin colas duraderas entre funciones: la persistencia es previa a n8n y `outbound_messages` existe como tabla, pero el reintento programado es trabajo de Fase 5.
