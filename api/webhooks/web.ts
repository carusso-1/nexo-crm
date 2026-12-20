import { createHash } from 'node:crypto';
import {
  asegurarContactoExterno,
  obtenerOCrearConversacion,
  registrarMensajeEntrante,
} from '../_lib/crmServer.js';
import {
  aplicarCors,
  leerJson,
  limiteAlcanzado,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';

/**
 * POST /api/webhooks/web  { nombre?, correo?, telefono?, empresa?, mensaje }
 * Endpoint público del chatbot/formulario del sitio web.
 * Crea o reutiliza el contacto y registra la conversación «Página web».
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, { ok: true, canal: 'Página web', configurado: true });
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Método no permitido.' });
      return;
    }
    if (limiteAlcanzado(req, 'web', 30)) {
      sendJson(res, 429, { error: 'Demasiados mensajes seguidos. Espera un minuto.' });
      return;
    }

    const body = await leerJson<Record<string, unknown>>(req);
    const mensaje = (typeof body.mensaje === 'string' ? body.mensaje : typeof body.texto === 'string' ? body.texto : '').trim();
    if (!mensaje || mensaje.length > 4000) {
      sendJson(res, 400, { error: 'El campo mensaje es obligatorio (máx. 4000 caracteres).' });
      return;
    }
    const nombre = typeof body.nombre === 'string' && body.nombre.trim() ? body.nombre.trim() : 'Visitante web';
    const correo =
      typeof body.correo === 'string' && body.correo.trim() ? body.correo.trim().toLowerCase() : undefined;
    const telefono = typeof body.telefono === 'string' && body.telefono.trim() ? body.telefono.trim() : undefined;
    const empresa = typeof body.empresa === 'string' && body.empresa.trim() ? body.empresa.trim() : undefined;

    const semilla = correo || `${nombre}|${telefono || ''}`;
    const idExterno =
      correo || 'web-' + createHash('sha256').update(semilla).digest('hex').slice(0, 24);

    const contacto = await asegurarContactoExterno({
      proveedor: 'Página web',
      idExterno,
      nombre,
      correo,
      telefono,
      empresa,
    });
    const conversacion = await obtenerOCrearConversacion(contacto.id, 'Página web');
    await registrarMensajeEntrante(conversacion.id, mensaje);

    sendJson(res, 200, {
      ok: true,
      conversacionId: conversacion.id,
      respuesta: `Gracias, ${nombre.split(' ')[0]}. Tu mensaje quedó registrado en nuestro CRM (folio ${conversacion.id.slice(0, 8)}). Horario de atención: lunes a viernes, 9:00–18:00. Te escribiremos pronto.`,
    });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    sendJson(res, 500, { error: detalle });
  }
}
