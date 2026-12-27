import {
  asegurarContactoExterno,
  obtenerOCrearConversacion,
  registrarEventoWebhook,
  registrarMensajeEntrante,
  type Proveedor,
} from './crmServer.js';
import { aplicarCors, leerCuerpoCrudo, sendJson, sendText, type ApiRequest, type ApiResponse } from './http.js';
import {
  normalizarMessenger,
  normalizarWhatsApp,
  responderVerificacionMeta,
  secretoAppMeta,
  verificarFirmaMeta,
} from './meta.js';

/**
 * Handler compartido para WhatsApp / Facebook / Instagram.
 * Meta usa el mismo mecanismo de verificación (GET hub.challenge)
 * y firma HMAC-SHA256 (X-Hub-Signature-256) en los tres productos.
 */
export function crearHandlerMeta(canal: Proveedor) {
  return async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
    if (aplicarCors(req, res)) return;
    try {
      const secreto = secretoAppMeta();

      if (req.method === 'GET') {
        const reto = responderVerificacionMeta(req);
        if (reto === '__RECHAZADO__') {
          sendJson(res, 403, { error: 'Token de verificación inválido.' });
          return;
        }
        if (reto !== null) {
          sendText(res, 200, reto);
          return;
        }
        sendJson(res, 200, {
          ok: true,
          canal,
          configurado: Boolean(secreto),
          detalle: secreto
            ? 'Webhook activo. Suscribe el campo de eventos en tu app de Meta.'
            : 'Falta META_APP_SECRET en el servidor (Vercel).',
        });
        return;
      }

      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Método no permitido.' });
        return;
      }
      if (!secreto) {
        sendJson(res, 503, { error: 'META_APP_SECRET no configurado en el servidor.' });
        return;
      }

      const crudo = await leerCuerpoCrudo(req);
      if (!verificarFirmaMeta(req, crudo)) {
        sendJson(res, 401, { error: 'Firma de Meta inválida.' });
        return;
      }

      const payload = JSON.parse(crudo.toString('utf8')) as unknown;
      const mensajes =
        canal === 'WhatsApp' ? normalizarWhatsApp(payload) : normalizarMessenger(payload);

      let registrados = 0;
      for (const m of mensajes) {
        if (m.idExternoMensaje) {
          const nuevo = await registrarEventoWebhook(
            canal, `${canal}:${m.idExternoMensaje}`, 'mensaje', { texto: m.texto },
          );
          if (!nuevo) continue; // webhook duplicado: no registrar dos veces
        }
        const contacto = await asegurarContactoExterno({
          proveedor: canal,
          idExterno: m.idExternoUsuario,
          nombre: m.nombre,
        });
        const conversacion = await obtenerOCrearConversacion(contacto.id, canal);
        const insertado = await registrarMensajeEntrante(conversacion.id, m.texto, m.idExternoMensaje);
        if (insertado) registrados += 1;
      }

      sendJson(res, 200, { ok: true, canal, mensajesRegistrados: registrados });
    } catch (err) {
      const detalle = err instanceof Error ? err.message : 'Error interno.';
      sendJson(res, 500, { error: detalle });
    }
  };
}
