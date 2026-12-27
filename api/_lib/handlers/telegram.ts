import {
  asegurarContactoExterno,
  obtenerOCrearConversacion,
  registrarEventoWebhook,
  registrarMensajeEntrante,
} from '../crmServer.js';
import {
  aplicarCors,
  cabecera,
  leerJson,
  limiteAlcanzado,
  secretoCoincide,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../http.js';

/**
 * POST /api/webhooks/telegram  (alias canónico: POST /api/telegram/webhook)
 *
 * Webhook HTTPS de Telegram para Nexo CRM (Vercel Functions).
 * Persistencia: usa setWebhook (HTTPS público, sin polling): la conexión
 * sobrevive a redeploys; se pierde solo si se rota el token, cambia el
 * dominio o se borra el bot. No uses localhost como webhook de producción.
 *
 * Variables requeridas en el servidor (Vercel → Settings → Environment Variables):
 *   TELEGRAM_BOT_TOKEN       Token del bot (@BotFather). Secret, solo servidor.
 *   TELEGRAM_WEBHOOK_SECRET  Secreto del webhook (inventado por ti, 32+ caracteres).
 *                            Debe coincidir con el secret_token de setWebhook.
 * Registro (una vez, o tras rotar token/dominio):
 *   POST https://api.telegram.org/bot<TOKEN>/setWebhook
 *     { "url": "https://nexo-crm-woad.vercel.app/api/telegram/webhook",
 *       "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
 *       "allowed_updates": ["message"],
 *       "drop_pending_updates": false, "max_connections": 40 }
 * Rotación del secreto: genera uno nuevo, actualízalo en Vercel, redespliega
 * y vuelve a registrar el webhook con el nuevo secret_token.
 *
 * Responde 200 rápido tras persistir (idempotencia por update_id y por
 * message_id). Cabecera de control: X-Telegram-Bot-Api-Secret-Token.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        canal: 'Telegram',
        webhook: 'https://nexo-crm-woad.vercel.app/api/telegram/webhook',
        configurado: Boolean(process.env.TELEGRAM_BOT_TOKEN),
        secretoConfigurado: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET),
        detalle: 'POST con X-Telegram-Bot-Api-Secret-Token == TELEGRAM_WEBHOOK_SECRET. Ver comentario del handler para setWebhook/rotación.',
      });
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Método no permitido.' });
      return;
    }
    const secreto = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!secreto) {
      sendJson(res, 503, { error: 'TELEGRAM_WEBHOOK_SECRET no configurado en el servidor.' });
      return;
    }
    if (!secretoCoincide(cabecera(req, 'x-telegram-bot-api-secret-token'), secreto)) {
      sendJson(res, 401, { error: 'Secreto de Telegram inválido.' });
      return;
    }
    if (limiteAlcanzado(req, 'telegram', 120)) {
      sendJson(res, 429, { error: 'Demasiados mensajes.' });
      return;
    }

    const payload = await leerJson<Record<string, unknown>>(req);

    // Idempotencia: Telegram reintenta updates; el mismo update_id no se procesa dos veces.
    if (typeof payload.update_id === 'number') {
      const nuevo = await registrarEventoWebhook('Telegram', `telegram:${payload.update_id}`, 'update', { update_id: payload.update_id });
      if (!nuevo) {
        sendJson(res, 200, { ok: true, ignorado: 'Update duplicado de Telegram.' });
        return;
      }
    }

    const message = payload.message as
      | { message_id?: unknown; text?: unknown; chat?: { id?: unknown }; from?: { id?: unknown; first_name?: unknown; last_name?: unknown; username?: unknown } }
      | undefined;
    const texto = typeof message?.text === 'string' ? message.text.trim() : '';
    const chatId =
      typeof message?.chat?.id === 'number' || typeof message?.chat?.id === 'string'
        ? String(message.chat.id)
        : undefined;

    if (!texto || !chatId) {
      sendJson(res, 200, { ok: true, ignorado: 'El update no trae texto de usuario.' });
      return;
    }

    const nombre =
      [message?.from?.first_name, message?.from?.last_name]
        .filter((p): p is string => typeof p === 'string' && p.length > 0)
        .join(' ') || undefined;

    const contacto = await asegurarContactoExterno({
      proveedor: 'Telegram',
      idExterno: chatId,
      nombre,
    });
    const conversacion = await obtenerOCrearConversacion(contacto.id, 'Telegram');
    const idExternoMensaje = typeof message?.message_id === 'number' ? String(message.message_id) : undefined;
    await registrarMensajeEntrante(conversacion.id, texto, idExternoMensaje);

    sendJson(res, 200, { ok: true, conversacionId: conversacion.id });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    sendJson(res, 500, { error: detalle });
  }
}
