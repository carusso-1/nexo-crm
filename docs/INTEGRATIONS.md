# Integraciones — guía práctica

> Regla de oro: una integración solo se muestra como **conectada** después de verificarla contra el proveedor real (botón «Verificar conexión» en la sección Integraciones, que llama a `/api/integrations/test`). Si no hay credenciales, el estado honesto es «Pendiente de credenciales».

## Telegram (primer canal externo completo) — estado: webhook activo

Bot verificado: **@CRM_DacoBot** (`getMe` OK). Webhook registrado el 2026-12-27:

- `setWebhook` → `ok=true` (“Webhook was set”)
- `getWebhookInfo` → `url=https://nexo-crm-woad.vercel.app/api/telegram/webhook` (canónica; `/api/webhooks/telegram` sigue como alias), `has_custom_certificate=false`, `allowed_updates=["message"]`, `pending=0`, `last_error_message` vacío
- Entrada probada con update firmado: creó conversación Telegram en Supabase y el **duplicado se ignoró** (`webhook_events.telegram:<update_id>`, 1 solo mensaje)
- Entrada real confirmada: el usuario envió `/start` y el mensaje quedó en la bandeja (2026-12-27).
- Salida real confirmada: con el token vigente en Vercel, `POST /api/channels/send` devolvió `enviado:true` y el mensaje llegó al chat del usuario. (Un token anterior devolvió `401 Unauthorized` tras rotación; se resolvió actualizando `TELEGRAM_BOT_TOKEN` en Vercel y redesplegando. El webhook de entrada no cambia.)

1. Habla con **@BotFather** → `/newbot` → copia el token. *(Si lo pegaste en un chat, revócalo con `/revoke` y usa el nuevo.)*
2. En **Vercel → Settings → Environment Variables** crea:
   - `TELEGRAM_BOT_TOKEN` = token del bot
   - `TELEGRAM_WEBHOOK_SECRET` = secreto inventado por ti (32+ caracteres)
3. Registra el webhook abriendo esta URL en tu navegador (sustituye los valores):
   `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://nexo-crm-woad.vercel.app/api/webhooks/telegram&secret_token=<TU_SECRETO>`
4. En la app: **Integraciones → Telegram → Verificar conexión** (debe decir «Bot conectado: @tu_bot»).
5. Abre el bot en Telegram y envía **/start** (o cualquier mensaje): aparecerá en la bandeja. Responde desde la bandeja y confirma la recepción en Telegram.
6. **Un solo responsable por bot**: o este webhook, o n8n. Nunca ambos a la vez.

## WhatsApp (Cloud API oficial)

1. En **Meta for Developers**: crea una app, agrega **WhatsApp**, registra un número (el de prueba sirve para empezar).
2. En Vercel: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` (el verify token lo inventas tú y lo pegas igual en Meta y en Vercel).
3. Webhook en Meta: `https://nexo-crm-woad.vercel.app/api/webhooks/whatsapp`, suscribe **messages**.
4. **Integraciones → WhatsApp → Verificar conexión**.
5. Nota: fuera de la ventana de 24 h, WhatsApp exige plantillas aprobadas; los mensajes libres fuera de ventana serán rechazados por Meta (el CRM lo reporta como no enviado).

## Facebook Messenger / Instagram

1. App de Meta con productos **Messenger** (e Instagram Messaging si aplica) y tu Página conectada.
2. Token de Página de larga duración → `META_PAGE_TOKEN` en Vercel (+ `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`).
3. Webhooks: `/api/webhooks/facebook` e `/api/webhooks/instagram` (suscribe `messages`).
4. Verifica con el botón en Integraciones. Instagram exige cuenta profesional vinculada a la Página y ventana de 24 h.

## Página web / widget

- Sin credenciales. Pega en tu sitio: `<script src="https://nexo-crm-woad.vercel.app/widget.js" async></script>`
- O llama directo: `POST /api/webhooks/web { "nombre": "...", "correo": "...", "mensaje": "..." }`
- Cada mensaje crea/actualiza la conversación del canal «Página web» (con límite anti-spam básico).

## n8n

- **Salida (CRM → n8n):** `N8N_WEBHOOK_URL` + `N8N_WEBHOOK_SECRET`. Cada evento llega firmado `X-CRM-Signature: sha256=...`.
- **Entrada (n8n → CRM):** nodo HTTP Request a `POST /api/webhooks/n8n` con `X-CRM-Webhook-Secret: <secreto>` y `{ "accion": "...", ... }`.
- Plantilla: `integrations/n8n/ejemplo-workflow.json` (Webhook entrante + consulta de métricas).
- Acciones: `registrar_mensaje` (defecto), `crear_contacto`, `cambiar_estado`, `crear_oportunidad`, `cambiar_etapa`.
- Constrúyelos paso a paso según la sección **Automatizaciones** de la app.

## Proveedores de IA (para el chatbot y el clasificador)

| Proveedor | Variable | Verificación |
|---|---|---|
| OpenRouter (recomendado) | `OPENROUTER_API_KEY` (+ `OPENROUTER_MODEL`) | Catálogo de modelos |
| OpenAI | `OPENAI_API_KEY` | Catálogo de modelos |
| Anthropic Claude | `ANTHROPIC_API_KEY` | Catálogo de modelos |
| Meta / Llama API | `META_API_KEY` | Endpoint de modelos |

Sin ninguna clave, el chatbot y el clasificador funcionan con el **generador local** (solo datos del CRM). Con clave, el modelo redacta sobre el mismo contexto acotado.
