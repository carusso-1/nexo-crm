import {
  construirContexto,
  llamarIA,
  proveedoresDisponibles,
  respuestaLocal,
  type ProveedorIA,
} from './_lib/chatCore.js';
import {
  aplicarCors,
  leerJson,
  limiteAlcanzado,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

/**
 * POST /api/chat { mensaje, proveedor? }
 * Chatbot ACOTADO al CRM: responde solo con datos reales de Supabase.
 * Con clave de IA en el servidor usa el modelo; sin clave, generador local.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método no permitido (usa POST).' });
    return;
  }
  if (limiteAlcanzado(req, 'chat', 20)) {
    sendJson(res, 429, { error: 'Demasiadas preguntas seguidas. Espera un minuto.' });
    return;
  }
  try {
    const body = await leerJson<{ mensaje?: unknown; proveedor?: unknown }>(req);
    const mensaje = typeof body.mensaje === 'string' ? body.mensaje.trim() : '';
    if (!mensaje || mensaje.length > 1000) {
      sendJson(res, 400, { error: 'Escribe una pregunta de hasta 1000 caracteres.' });
      return;
    }
    const pedido =
      body.proveedor === 'openai' || body.proveedor === 'anthropic' || body.proveedor === 'meta'
        ? (body.proveedor as ProveedorIA)
        : undefined;

    const ctx = await construirContexto(mensaje);
    const disponibles = proveedoresDisponibles();
    const orden: ProveedorIA[] = pedido
      ? [pedido, ...disponibles.filter((p) => p !== pedido)]
      : disponibles;

    for (const proveedor of orden) {
      try {
        const respuesta = await llamarIA(proveedor, mensaje, ctx.textoContexto);
        sendJson(res, 200, {
          respuesta,
          modo: `ia-${proveedor}`,
          fuentes: ctx.fuentes,
          proveedor,
        });
        return;
      } catch {
        // cae al siguiente proveedor o al generador local
      }
    }

    sendJson(res, 200, {
      respuesta: respuestaLocal(ctx, mensaje),
      modo: 'local',
      fuentes: ctx.fuentes,
      proveedor: null,
      aviso: disponibles.length === 0
        ? 'Sin claves de IA en el servidor: respuesta generada localmente solo con datos del CRM.'
        : 'Los proveedores de IA no respondieron: respuesta generada localmente con datos del CRM.',
    });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    sendJson(res, 500, { error: detalle });
  }
}
