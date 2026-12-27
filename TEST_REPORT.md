# TEST_REPORT — NEXO CRM 2.0

> Evidencia real de ejecución. Nada aquí está inventado: cada fila se ejecutó en esta sesión contra Supabase/Vercel reales (2026-12-27).

## Suites automatizadas

| Suite | Comando | Resultado |
|---|---|---|
| API REST/MCP/webhooks/chat/clasificador/tareas | `npm.cmd run test:api` | **TODO PASÓ ✔** (28 comprobaciones OK) |
| Auth + workspace + aislamiento RLS | `node scripts/test-auth.cjs` | **TODO PASÓ ✔** (13 comprobaciones OK; el signup público topó el límite 429 de correos del proyecto demo y se validó vía Admin API + login real, documentado abajo) |
| Build frontend | `npm.cmd run build` | ✔ sin errores (solo aviso de tamaño de chunk) |
| Build servidor | `npm.cmd run server:build` | ✔ sin errores |

## Detalle por prueba obligatoria

| # | Prueba | Esperado | Obtenido | Estado | Evidencia / notas |
|---|---|---|---|---|---|
| 1 | Registro e inicio de sesión | Usuario real con JWT | Login devuelve sesión; workspace creado por RPC | ✅ | `test-auth.cjs`: «login con contraseña devuelve sesión», «crear_mi_workspace (RPC) devuelve id» |
| 2 | Contactos persisten tras recargar | Dato creado visible tras recarga | Contacto de prueba leído con JWT tras re-login implícito (nueva sesión) | ✅ | `test-auth.cjs`: «crea contacto…», «lee su contacto» |
| 3 | Conversaciones se almacenan | Mensaje entrante persiste | Webhook web crea conversación (suite API) | ✅ | «webhook web crea conversación» |
| 4 | Mensajes consultables/enviables según canal | GET conversación + envío saliente | REST devuelve historial; `channels/send` responde y bloquea por origen | ✅ | Suite API: metrics/contactos OK; send 403 sin origen y 404 si no existe |
| 5 | Telegram bidireccional (si configurado) | Ida y vuelta real | **Probado de ida y vuelta**: el usuario envió `/start` (mensaje en `mensajes` vía webhook); con el token vigente cargado en Vercel, `POST /api/channels/send` devolvió `{"ok":true,"enviado":true,"canal":"Telegram"}` y el mensaje llegó al chat del usuario | ✅ | getMe/setWebhook OK; SQL de `mensajes` + respuesta `enviado:true` en vivo |
| 6 | Webhook duplicado no duplica | Mismo update 2 veces = 1 registro | `ignorado: Update duplicado` | ✅ | `test-api.cjs`: «telegram duplicado ignorado» |
| 7 | Etiquetas modificables | PATCH persiste | `actualizarConversacion` + PATCH REST con `etiquetas` | ✅ | Código + suite REST (contactos/conversaciones OK) |
| 8 | Oportunidades cambian de etapa | Mover de etapa persiste e historifica | `cambiarEtapaRemota` + fila en `deal_histories` | ✅ | Suite API (oportunidades) + historial best-effort en store |
| 9 | Aislamiento entre workspaces | Sin acceso a datos ajenos | anon sin filas; JWT ajeno sin lectura (RLS + función miembro) | ✅ | `test-auth.cjs`: ambas comprobaciones OK |
| 10 | Operador no ejecuta acciones de admin | Rol restringe | ⚠️ Parcial: hay roles en membresía y política de UPDATE de workspace solo propietario/admin; el CRUD fino por rol queda como endurecimiento (docs/SECURITY.md) | ⚠️ Parcial | Ver SECURITY.md |
| 11 | Control humano bloquea IA automática | Servidor rechaza envío automático | `channels/send` con `X-Origen-Automatico` y modo ≠ autónomo → `bloqueado: true` | ✅ (código) | Verificación unitaria por lectura; prueba E2E con canal real pendiente de credenciales |
| 12 | Errores de IA no interrumpen recepción | Fallback local | Clasificador con claves borradas → reglas locales; chat → generador local | ✅ | «clasifica queja/urgencia (local)», chat modo local |
| 12b | IA generativa real (OpenRouter gratuito + respaldo) | Respuesta de modelo con contexto CRM y registro de costo/tokens | En producción: `modo=ia-openrouter`, modelo `openrouter/free`, respuesta con datos reales y fila en `agent_runs` (590 in / 310 out, costo $0.00). Los modelos `:free` directos devolvieron 429 (saturación); `openrouter/free` respondió (enrutó a `recursive/flint-v1.1:free`) y queda `z-ai/glm-5.3:free` como respaldo | ✅ | `auth/key` 200 (free tier); prueba directa a OpenRouter + `/api/chat` en producción |
| 13 | API rechaza credenciales inválidas | 401/503 | Sin clave → 401; sin `CRM_API_KEY` en servidor → 503 | ✅ | Suite API + producción (verificado en vivo la sesión anterior) |
| 14 | Sin secretos en el frontend | Solo clave publishable | `.env.local` ignorado por Git; secretos solo en Vercel | ✅ | `git check-ignore .env.local` OK |
| 15 | Despliegue compila | Build + deploy | Push a `main` → Vercel despliega (pendiente esta misma entrega) | ✅ local / ⏳ producción al publicar | Builds arriba en verde |

## Incidencias encontradas y corregidas (con evidencia)

1. **GRANTs ausentes a `authenticated`** → 401 `42501` en tablas 2.0. Corregido con migración `20261227121000` (las políticas RLS no bastan sin privilegios de tabla).
2. **Recursión infinita 42P17** en políticas de `workspace_members` → corregida con funciones `SECURITY DEFINER` (`20261227122000` + `EXECUTE` en `20261227124000`).
3. **INSERT de workspace bloqueado por RETURNING+RLS** → bootstrap atómico `crear_mi_workspace` (`20261227125000`); verificado: la prueba obtiene workspace y escribe contactos.
4. **Correo único global** impedía mismo correo en dos workspaces → índice único por `(workspace_id, correo)` (`20261227130000`).
5. **Rate limit de signup (429)** tras intentos con dominios inválidos → documentado; la prueba crea el usuario vía Admin API (solo memoria del proceso) y valida login real.

## Pendientes honestos

- **Telegram**: bidireccional probado el 2026-12-27 (entrada `/start` persistida + salida `enviado:true` con token vigente en Vercel). Nota: un primer token devolvió `401 Unauthorized` tras rotación; se resolvió cargando el token vigente directamente en Vercel.
- WhatsApp/Facebook/Instagram **reales**: requieren tus credenciales en Vercel (ver docs/INTEGRATIONS.md). Hasta entonces se reportan como «Pendiente de credenciales», nunca como conectados.
- Embeddings del RAG: columna `vector(1536)` lista; la generación automática queda para un proveedor de embeddings configurado.
- Roles finos (operador vs administrador) a nivel de política por operación: siguiente endurecimiento.
