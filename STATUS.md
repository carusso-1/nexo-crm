# STATUS — NEXO CRM 2.0 AI Operations Hub

> Última actualización: 2026-12-27 · Rama: `main` · Recuperación: rama `backup/pre-2.0-fase011` + tag `v1.1-fase011`

## Línea base (Fase 1.1, ya en producción)

| Componente | Estado real |
|---|---|
| Vite + React + TS SPA | ✅ Dashboard, Contactos, Conversaciones, Pipeline, Integraciones, Chatbot |
| Supabase Postgres (`contactos`, `conversaciones`, `mensajes`, `oportunidades`, `identidades_externas`) | ✅ Conectado, RLS demo anónima, seed automático |
| Vercel Functions (`api/`) | ✅ REST `/api/v1`, MCP `/api/mcp`, webhooks WhatsApp/Facebook/Instagram/Telegram/Web/n8n, `channels/send`, `chat` |
| MCP stdio local | ✅ `mcp-server/server.mjs` (puente) |
| GitHub Pages + Vercel | ✅ Ambos publicados, misma BD |
| Auth de usuarios | ❌ No existía (RLS demo abierta) — Fase 1 de 2.0 |
| OpenRouter | ❌ No existía (OpenAI/Anthropic/Meta adapters sí) — Fase 3 |

## FASE 1 — Núcleo funcional (en curso)

- [ ] Supabase Auth (registro/login/logout) + `profiles`/`workspaces`/`workspace_members` con RLS por workspace
- [ ] `workspace_id` en tablas existentes + backfill + datos demo «Comercial Nova México»
- [ ] Contactos/empresas con campos extra, duplicados controlados
- [ ] Bandeja: etiquetas editables, modo humano/copiloto/autónomo, notas privadas, pospuesta
- [ ] Pipeline: 7 etapas + probabilidad/cierre/responsable/producto/motivo pérdida + historial
- [ ] Tareas (tabla + módulo)
- [ ] Realtime en bandeja

## FASE 2 — CRM conectado

- [x] Asistente Telegram con verificación `getMe` (bot @CRM_DacoBot verificado; token cargado en Vercel como Secret, sin exponerlo)
- [x] Webhook Telegram registrado (`setWebhook` OK, `pending=0`, sin errores) en URL canónica `/api/telegram/webhook` (alias `/api/webhooks/telegram`); batería 5/5 verificada en producción (getMe, webhookInfo, POST firmado + duplicado ignorado, 401 sin secreto, salida `enviado:true`)
- [x] Control humano aplicado en servidor (`channels/send` bloquea autónomo si humano/copiloto)
- [x] Borradores IA con aprobación (copiloto) en bandeja
- [x] Idempotencia de webhooks (`webhook_events` + `mensajes.id_externo` único) — probado en producción: duplicado ignorado, 1 mensaje
- [x] Saliente real a Telegram: tras `/start` del usuario y con el token vigente en Vercel, `POST /api/channels/send` devolvió `enviado:true` (mensaje entregado al chat del usuario) — **ida y vuelta probadas**

## FASE 3 — CRM inteligente

- [x] OpenRouter como proveedor IA (clave cargada en Vercel; modelo gratuito primario `openrouter/free` + respaldo `z-ai/glm-5.3:free`; probado en producción: `modo=ia-openrouter`, costo reportado $0.00, tokens registrados en `agent_runs`)
- [x] Clasificador (`/api/agents/classify`, estructurado validado + fallback local por reglas)
- [x] AI Agent Studio (agentes CRUD + presets) y `agent_runs` (registro de ejecuciones)
- [x] Copiloto con contexto incluyendo KB/tareas

## FASE 4 — Automatización y ventas

- [ ] Automation Center (workflows registrados + eventos) y 3 JSON de n8n
- [ ] Analítica (tiempos de respuesta/resolución, IA vs humano, consumo)
- [ ] API/MCP: tareas

## FASE 5 — Plataforma avanzada

- [ ] Knowledge Hub (documentos + chunks + recuperación léxica; embeddings/pgvector: columna lista, generación pendiente de proveedor)
- [ ] Control de costos (tokens/costo reportado por proveedor; suspensión por presupuesto)
- [ ] SLA básico (sin atender > 24 h) en Inicio/Analítica
- [ ] Equipo y Configuración (roles, diagnósticos, onboarding)

## Pendientes que requieren al usuario (credenciales)

- Token de bot de Telegram (@BotFather) → variable `TELEGRAM_BOT_TOKEN` + secreto en Vercel
- Apps de Meta (WhatsApp/Facebook/Instagram): tokens y secretos en Vercel
- `OPENROUTER_API_KEY` (u OpenAI/Anthropic/Meta) en Vercel para IA generativa real
- `CRM_API_KEY` definida por el usuario en Vercel para activar API/MCP en producción
- `N8N_WEBHOOK_URL` de su instancia n8n

## Reglas de esta etapa

- Nada se marca «conectado/verificado» sin haber comprobado el endpoint.
- Sin claves en el frontend ni en Git. `CRM_API_KEY` y secretos solo en Vercel.
- Cada fase termina con pruebas + este archivo actualizado + commit.
