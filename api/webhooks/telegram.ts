import {
  asegurarContactoExterno,
  obtenerOCrearConversacion,
  registrarEventoWebhook,
  registrarMensajeEntrante,
} from '../_lib/crmServer.js';
import {
  aplicarCors,
  cabecera,
  leerJson,
  limiteAlcanzado,
  secretoCoincide,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';

/**
 * POST /api/webhooks/telegram
 * Telegram envía updates aquí (setWebhook con secret_token).
 * Cabecera de control: X-Telegram-Bot-Api-Secret-Token == TELEGRAM_WEBHOOK_SECRET.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        canal: 'Telegram',
        configurado: Boolean(process.env.TELEGRAM_BOT_TOKEN),
        detalle: 'Registra esta URL con setWebhook incluyendo secret_token = TELEGRAM_WEBHOOK_SECRET.',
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
