# Guías — instalación, despliegue, errores y operador principiante

## Instalación local

```powershell
npm.cmd install
npm.cmd run dev        # http://localhost:5173
Copy-Item .env.example .env.local   # y pega URL + clave publishable de tu Supabase
```

> `.env.local` está en `.gitignore`: jamás se sube. La clave que va ahí es solo la **pública** (publishable/anon).

## Despliegue

- **GitHub:** `git add -A && git commit -m "..." && git push origin main`
- **Vercel:** conectado al repo; cada push a `main` despliega. Variables del servidor en *Settings → Environment Variables* (ver `.env.example`, sección 2).
- **GitHub Pages:** la app estática sigue publicada; requiere login igual (los datos vienen de tu workspace en Supabase).

## Errores frecuentes y arreglo

| Síntoma | Causa probable | Solución |
|---|---|---|
| Pantalla de login al abrir la app | RLS por workspace activa (correcto) | Inicia sesión o crea tu cuenta |
| «Email rate limit exceeded» (429) al registrarse | Límite de correos del proyecto Supabase demo | Espera unos minutos o crea el usuario desde el panel de Supabase (Authentication → Users) y luego entra con su contraseña |
| API/MCP responden 503 | Falta `CRM_API_KEY` en Vercel | Créala tú en Vercel (nunca en el código) |
| Webhook de Telegram no llega | URL/secreto incorrectos o n8n compitiendo por el mismo bot | Revisa `setWebhook`, un solo responsable por bot |
| WhatsApp no verifica | Verify token distinto entre Meta y Vercel | Debe coincidir carácter por carácter |
| Mensajes duplicados | Reintentos del proveedor | Ya mitigado: idempotencia por `update_id`/`id_externo`; si persiste, revisa que no haya dos webhooks apuntando al mismo bot |
| «Infinite recursion detected» (42P17) | Política RLS autorreferenciada en `workspace_members` | Ya corregido con funciones `SECURITY DEFINER`; no vuelvas a consultar `workspace_members` dentro de sus propias políticas |
| La conversación no se actualiza sola | Realtime requiere sesión válida | Recarga; verifica que estás dentro de tu workspace |

## Operador principiante (flujo diario)

1. **Inicio:** revisa abiertas, escalados y el simulador demo si quieres practicar.
2. **Bandeja de entrada:** abre una conversación → clasifícala con IA → ajusta prioridad/etiquetas → usa «Sugerir respuesta» (copiloto) y envía tú.
3. **Modo de control:** si la conversación es delicada, usa **Tomar control humano**: el servidor bloqueará cualquier envío automático.
4. **Copiloto IA:** pregunta por pendientes, quejas o seguimientos; cita siempre los chips de fuente que muestra la respuesta.
5. **Tareas:** crea el seguimiento y asígnalo; las vencidas se marcarán en rojo.
6. **Pipeline:** mueve la oportunidad de etapa; el historial queda guardado.
7. **Integraciones:** antes de anunciar un canal como activo, pulsa **Verificar conexión (real)**.

## Enlaces oficiales

- Supabase: https://supabase.com/docs
- Vercel: https://vercel.com/docs
- GitHub: https://docs.github.com
- Telegram Bot API: https://core.telegram.org/bots/api
- OpenRouter: https://openrouter.ai/docs
- n8n: https://docs.n8n.io
- WhatsApp (Meta): https://developers.facebook.com/docs/whatsapp
- MCP: https://modelcontextprotocol.io
