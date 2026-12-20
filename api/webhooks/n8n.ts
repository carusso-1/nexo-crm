import {
  actualizarConversacion,
  asegurarContactoExterno,
  buscarContactoPorCorreo,
  crearContacto,
  crearOportunidad,
  obtenerOCrearConversacion,
  obtenerConversacion,
  registrarMensajeEntrante,
  type Proveedor,
} from '../_lib/crmServer.js';
import {
  aplicarCors,
  leerJson,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { secretoN8n, verificarSecretoEntrante } from '../_lib/n8n.js';

/**
 * POST /api/webhooks/n8n — entrada desde n8n hacia el CRM.
 * Autenticación: cabecera X-CRM-Webhook-Secret o Authorization: Bearer
 * con el valor de N8N_WEBHOOK_SECRET (el mismo que firma la salida).
 *
 * Acciones (campo "accion", por defecto "registrar_mensaje"):
 *  - registrar_mensaje { canal, mensaje, contacto?: {id?, nombre?, correo?, telefono?, empresa?, id_externo?}, prioridad? }
 *  - crear_contacto    { contacto: { nombre, correo, empresa, telefono?, canal_origen? } }
 *  - cambiar_estado    { conversacion_id, estado?, prioridad? }
 *  - crear_oportunidad { oportunidad: { nombre, valor_estimado, etapa?, notas? }, contacto_id | contacto.correo }
 *  - cambiar_etapa     { oportunidad_id, etapa }
 */
const CANALES_VALIDOS: Proveedor[] = ['WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Página web'];

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        canal: 'n8n',
        configurado: Boolean(secretoN8n()),
        detalle: 'POST con X-CRM-Webhook-Secret y { accion, ...datos } (ver README).',
      });
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Método no permitido.' });
      return;
    }
    if (!secretoN8n()) {
      sendJson(res, 503, { error: 'N8N_WEBHOOK_SECRET no configurado en el servidor.' });
      return;
    }
    if (!verificarSecretoEntrante(req)) {
      sendJson(res, 401, { error: 'Secreto de n8n inválido.' });
      return;
    }

    const body = await leerJson<Record<string, any>>(req);
    const accion = typeof body.accion === 'string' ? body.accion : 'registrar_mensaje';

    if (accion === 'crear_contacto') {
      const c = (body.contacto ?? {}) as Record<string, any>;
      if (!c.nombre || !c.correo || !c.empresa) {
        sendJson(res, 400, { error: 'contacto requiere nombre, correo y empresa.' });
        return;
      }
      const previo = await buscarContactoPorCorreo(String(c.correo));
      if (previo) {
        sendJson(res, 200, { ok: true, accion, contacto: previo, reutilizado: true });
        return;
      }
      const contacto = await crearContacto({
        nombreCompleto: String(c.nombre),
        correo: String(c.correo),
        telefono: c.telefono ? String(c.telefono) : undefined,
        empresa: String(c.empresa),
        canalOrigen: (c.canal_origen as never) || 'Referido',
        etiquetas: Array.isArray(c.etiquetas) ? c.etiquetas.map(String) : ['n8n'],
        notas: typeof c.notas === 'string' ? c.notas : 'Creado vía n8n.',
      });
      sendJson(res, 201, { ok: true, accion, contacto });
      return;
    }

    if (accion === 'cambiar_estado') {
      const id = String(body.conversacion_id || body.conversacionId || '');
      if (!id) { sendJson(res, 400, { error: 'Falta conversacion_id.' }); return; }
      const conv = await actualizarConversacion(id, {
        estado: typeof body.estado === 'string' ? body.estado : undefined,
        prioridad: typeof body.prioridad === 'string' ? body.prioridad : undefined,
      });
      sendJson(res, conv ? 200 : 404, { ok: Boolean(conv), accion, conversacion: conv });
      return;
    }

    if (accion === 'crear_oportunidad') {
      const o = (body.oportunidad ?? {}) as Record<string, any>;
      const contactoId = String(body.contacto_id || body.contactoId || '');
      if (!o.nombre || !contactoId) {
        sendJson(res, 400, { error: 'oportunidad.nombre y contacto_id son obligatorios.' });
        return;
      }
      const oportunidad = await crearOportunidad({
        nombre: String(o.nombre),
        contactoId,
        valorEstimado: Number(o.valor_estimado ?? o.valorEstimado ?? 0),
        etapa: (o.etapa as never) || 'nuevo',
        notas: typeof o.notas === 'string' ? o.notas : '',
      });
      sendJson(res, 201, { ok: true, accion, oportunidad });
      return;
    }

    if (accion === 'cambiar_etapa') {
      const { actualizarOportunidad } = await import('../_lib/crmServer.js');
      const id = String(body.oportunidad_id || body.oportunidadId || '');
      if (!id || !body.etapa) {
        sendJson(res, 400, { error: 'oportunidad_id y etapa son obligatorios.' });
        return;
      }
      const oportunidad = await actualizarOportunidad(id, { etapa: body.etapa });
      sendJson(res, oportunidad ? 200 : 404, { ok: Boolean(oportunidad), accion, oportunidad });
      return;
    }

    // registrar_mensaje (por defecto)
    const canalRaw = typeof body.canal === 'string' ? body.canal : 'Página web';
    const canal = (CANALES_VALIDOS.includes(canalRaw as Proveedor) ? canalRaw : 'Página web') as Proveedor;
    const texto = typeof body.mensaje === 'string' ? body.mensaje : typeof body.texto === 'string' ? body.texto : '';
    if (!texto.trim()) {
      sendJson(res, 400, { error: 'Falta el campo mensaje.' });
      return;
    }
    const c = (body.contacto ?? {}) as Record<string, any>;
    let contactoId = typeof c.id === 'string' ? c.id : undefined;
    if (!contactoId && typeof body.contacto_id === 'string') contactoId = body.contacto_id;
    if (!contactoId) {
      const externo = await asegurarContactoExterno({
        proveedor: canal === 'Página web' ? 'Página web' : canal,
        idExterno: String(c.id_externo || c.correo || c.telefono || `n8n-${Date.now()}`),
        nombre: typeof c.nombre === 'string' ? c.nombre : undefined,
        correo: typeof c.correo === 'string' ? c.correo : undefined,
        telefono: typeof c.telefono === 'string' ? c.telefono : undefined,
        empresa: typeof c.empresa === 'string' ? c.empresa : undefined,
      });
      contactoId = externo.id;
    }
    const conversacion = await obtenerOCrearConversacion(
      contactoId, canal,
      body.prioridad === 'alta' || body.prioridad === 'baja' ? body.prioridad : 'media',
    );
    await registrarMensajeEntrante(conversacion.id, texto.trim());
    const actual = await obtenerConversacion(conversacion.id);
    sendJson(res, 200, { ok: true, accion, conversacion: actual });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    sendJson(res, 500, { error: detalle });
  }
}
