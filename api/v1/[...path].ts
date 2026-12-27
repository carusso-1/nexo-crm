import {
  CANALES,
  ESTADOS_CONVERSACION,
  ETAPAS_OPORTUNIDAD,
  ORIGENES_CONTACTO,
} from '../../src/types/models.js';
import {
  actualizarContacto,
  actualizarConversacion,
  actualizarOportunidad,
  actualizarTarea,
  buscarContactoPorCorreo,
  buscarContactos,
  crearContacto,
  crearConversacionNueva,
  crearOportunidad,
  crearTarea,
  listarConversaciones,
  listarOportunidades,
  listarTareas,
  obtenerContacto,
  obtenerConversacion,
  registrarMensajeAgente,
  resumenMetricas,
} from '../_lib/crmServer.js';
import {
  aplicarCors,
  leerJson,
  requiereApiKey,
  sendJson,
  urlDe,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { despacharEventoN8n } from '../_lib/n8n.js';

/**
 * API REST del CRM: /api/v1/*
 * Autenticación: Authorization: Bearer <CRM_API_KEY> (todos los permisos
 * de lectura/escritura del CRM; sin la clave del servidor no responde).
 *
 *   GET    /api/v1/health
 *   GET    /api/v1/metrics
 *   GET    /api/v1/contactos?busqueda=&canal=&limite=
 *   POST   /api/v1/contactos
 *   GET    /api/v1/contactos/:id
 *   PATCH  /api/v1/contactos/:id
 *   GET    /api/v1/conversaciones?estado=&canal=&limite=
 *   POST   /api/v1/conversaciones
 *   GET    /api/v1/conversaciones/:id
 *   PATCH  /api/v1/conversaciones/:id        { estado?, prioridad? }
 *   POST   /api/v1/conversaciones/:id/mensajes { texto }
 *   GET    /api/v1/oportunidades?etapa=
 *   POST   /api/v1/oportunidades
 *   GET    /api/v1/oportunidades/:id
 *   PATCH  /api/v1/oportunidades/:id
 */

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Cuerpo = Record<string, any>;

function segmentos(req: ApiRequest): string[] {
  const q = req.query?.path;
  if (Array.isArray(q)) return q.map(String);
  if (typeof q === 'string' && q) return q.split('/');
  return urlDe(req).pathname.replace(/^\/api\/v1\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

function fallo(res: ApiResponse, status: number, mensaje: string, code = 'error'): void {
  sendJson(res, status, { error: { code, message: mensaje } });
}

function esDuplicado(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  const seg = segmentos(req);
  const url = urlDe(req);

  if (seg.length === 1 && seg[0] === 'health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, servicio: 'nexo-crm-api', version: '1.0.0' });
    return;
  }
  if (!requiereApiKey(req, res)) return;

  try {
    // ---------- Métricas ----------
    if (seg.length === 1 && seg[0] === 'metrics' && req.method === 'GET') {
      sendJson(res, 200, { data: await resumenMetricas() });
      return;
    }

    // ---------- Contactos ----------
    if (seg[0] === 'contactos') {
      if (seg.length === 1 && req.method === 'GET') {
        const limite = Math.min(100, Number(url.searchParams.get('limite') || 20) || 20);
        const datos = await buscarContactos(
          url.searchParams.get('busqueda') || url.searchParams.get('q') || undefined,
          url.searchParams.get('canal') || undefined,
          limite,
        );
        sendJson(res, 200, { data: datos });
        return;
      }
      if (seg.length === 1 && req.method === 'POST') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const nombre = String(b.nombreCompleto || b.nombre_completo || '').trim();
        const correo = String(b.correo || '').trim();
        const empresa = String(b.empresa || '').trim();
        const canalOrigen = String(b.canalOrigen || b.canal_origen || '');
        if (!nombre || !correo || !empresa) return fallo(res, 422, 'nombreCompleto, correo y empresa son obligatorios.');
        if (!CORREO_RE.test(correo)) return fallo(res, 422, 'El correo no tiene un formato válido.');
        if (!(ORIGENES_CONTACTO as readonly string[]).includes(canalOrigen)) {
          return fallo(res, 422, `canalOrigen debe ser uno de: ${ORIGENES_CONTACTO.join(', ')}.`);
        }
        if (await buscarContactoPorCorreo(correo)) return fallo(res, 409, 'Ya existe un contacto con ese correo.', 'duplicado');
        try {
          const contacto = await crearContacto({
            nombreCompleto: nombre, correo, empresa,
            telefono: b.telefono ? String(b.telefono) : undefined,
            canalOrigen: canalOrigen as never,
            etiquetas: Array.isArray(b.etiquetas) ? b.etiquetas.map(String) : [],
            notas: typeof b.notas === 'string' ? b.notas : '',
          });
          sendJson(res, 201, { data: contacto });
        } catch (err) {
          if (esDuplicado(err)) return fallo(res, 409, 'Ya existe un contacto con ese correo.', 'duplicado');
          throw err;
        }
        return;
      }
      if (seg.length === 2 && req.method === 'GET') {
        const contacto = await obtenerContacto(seg[1]);
        if (!contacto) return fallo(res, 404, 'Contacto no encontrado.');
        sendJson(res, 200, { data: contacto });
        return;
      }
      if (seg.length === 2 && req.method === 'PATCH') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        if (typeof b.correo === 'string') {
          const otro = await buscarContactoPorCorreo(b.correo);
          if (otro && otro.id !== seg[1]) return fallo(res, 409, 'Ya existe otro contacto con ese correo.', 'duplicado');
        }
        const contacto = await actualizarContacto(seg[1], {
          nombreCompleto: b.nombreCompleto ?? b.nombre_completo,
          correo: typeof b.correo === 'string' ? b.correo : undefined,
          telefono: b.telefono !== undefined ? (b.telefono ? String(b.telefono) : null) : undefined,
          empresa: b.empresa,
          canalOrigen: b.canalOrigen ?? b.canal_origen,
          etiquetas: Array.isArray(b.etiquetas) ? b.etiquetas.map(String) : undefined,
          notas: b.notas,
        });
        if (!contacto) return fallo(res, 404, 'Contacto no encontrado.');
        sendJson(res, 200, { data: contacto });
        return;
      }
    }

    // ---------- Conversaciones ----------
    if (seg[0] === 'conversaciones') {
      if (seg.length === 1 && req.method === 'GET') {
        const datos = await listarConversaciones({
          estado: url.searchParams.get('estado') || undefined,
          canal: url.searchParams.get('canal') || undefined,
          limite: Math.min(100, Number(url.searchParams.get('limite') || 20) || 20),
        });
        sendJson(res, 200, { data: datos });
        return;
      }
      if (seg.length === 1 && req.method === 'POST') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const contactoId = String(b.contactoId || b.contacto_id || '');
        const canal = String(b.canal || '');
        if (!contactoId) return fallo(res, 422, 'contactoId es obligatorio.');
        if (!(CANALES as readonly string[]).includes(canal)) {
          return fallo(res, 422, `canal debe ser uno de: ${CANALES.join(', ')}.`);
        }
        if (!(await obtenerContacto(contactoId))) return fallo(res, 404, 'El contacto indicado no existe.');
        const conversacion = await crearConversacionNueva({
          contactoId, canal: canal as never,
          prioridad: ['baja', 'media', 'alta'].includes(b.prioridad) ? b.prioridad : 'media',
        });
        const texto = typeof b.mensaje === 'string' ? b.mensaje.trim() : '';
        if (texto) {
          const { registrarMensajeEntrante } = await import('../_lib/crmServer.js');
          await registrarMensajeEntrante(conversacion.id, texto);
        }
        sendJson(res, 201, { data: await obtenerConversacion(conversacion.id) });
        return;
      }
      if (seg.length === 2 && req.method === 'GET') {
        const conv = await obtenerConversacion(seg[1]);
        if (!conv) return fallo(res, 404, 'Conversación no encontrada.');
        sendJson(res, 200, { data: conv });
        return;
      }
      if (seg.length === 2 && req.method === 'PATCH') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const estados = ESTADOS_CONVERSACION.map((e) => e.valor);
        if (b.estado !== undefined && !estados.includes(b.estado)) {
          return fallo(res, 422, `estado debe ser uno de: ${estados.join(', ')}.`);
        }
        if (b.prioridad !== undefined && !['baja', 'media', 'alta'].includes(b.prioridad)) {
          return fallo(res, 422, 'prioridad debe ser baja, media o alta.');
        }
        const conv = await actualizarConversacion(seg[1], {
          estado: b.estado, prioridad: b.prioridad,
          modoControl: b.modoControl || b.modo_control,
          categoria: b.categoria, resumenIa: b.resumenIa || b.resumen_ia,
          agenteResponsable: b.agenteResponsable || b.agente_responsable,
          etiquetas: Array.isArray(b.etiquetas) ? b.etiquetas.map(String) : undefined,
        });
        if (!conv) return fallo(res, 404, 'Conversación no encontrada.');
        sendJson(res, 200, { data: conv });
        return;
      }
      if (seg.length === 3 && seg[2] === 'mensajes' && req.method === 'POST') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const texto = typeof b.texto === 'string' ? b.texto.trim() : '';
        if (!texto) return fallo(res, 422, 'El campo texto es obligatorio.');
        const conv = await obtenerConversacion(seg[1]);
        if (!conv) return fallo(res, 404, 'Conversación no encontrada.');
        await registrarMensajeAgente(conv.id, texto);
        void despacharEventoN8n('mensaje.enviado', { conversacionId: conv.id, canal: conv.canal, texto, via: 'api' });
        sendJson(res, 201, { data: await obtenerConversacion(conv.id) });
        return;
      }
    }

    // ---------- Oportunidades ----------
    if (seg[0] === 'oportunidades') {
      const etapas = ETAPAS_OPORTUNIDAD.map((e) => e.valor);
      if (seg.length === 1 && req.method === 'GET') {
        const datos = await listarOportunidades(url.searchParams.get('etapa') || undefined);
        sendJson(res, 200, { data: datos });
        return;
      }
      if (seg.length === 1 && req.method === 'POST') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const nombre = String(b.nombre || '').trim();
        const contactoId = String(b.contactoId || b.contacto_id || '');
        const valor = Number(b.valorEstimado ?? b.valor_estimado ?? 0);
        if (!nombre || !contactoId) return fallo(res, 422, 'nombre y contactoId son obligatorios.');
        if (Number.isNaN(valor) || valor < 0) return fallo(res, 422, 'valorEstimado debe ser un número mayor o igual a 0.');
        const etapa = etapas.includes(b.etapa) ? b.etapa : 'nuevo';
        if (!(await obtenerContacto(contactoId))) return fallo(res, 404, 'El contacto indicado no existe.');
        const oportunidad = await crearOportunidad({
          nombre, contactoId, valorEstimado: Math.round(valor), etapa,
          notas: typeof b.notas === 'string' ? b.notas : '',
          probabilidad: b.probabilidad !== undefined ? Number(b.probabilidad) : undefined,
          moneda: typeof b.moneda === 'string' ? b.moneda : undefined,
          fechaCierre: typeof b.fechaCierre === 'string' ? b.fechaCierre : undefined,
          responsable: typeof b.responsable === 'string' ? b.responsable : undefined,
          producto: typeof b.producto === 'string' ? b.producto : undefined,
          motivoPerdida: typeof b.motivoPerdida === 'string' ? b.motivoPerdida : undefined,
        });
        sendJson(res, 201, { data: oportunidad });
        return;
      }
      if (seg.length === 2 && req.method === 'GET') {
        const lista = await listarOportunidades(undefined, 500);
        const oportunidad = lista.find((o) => o.id === seg[1]);
        if (!oportunidad) return fallo(res, 404, 'Oportunidad no encontrada.');
        sendJson(res, 200, { data: oportunidad });
        return;
      }
      if (seg.length === 2 && req.method === 'PATCH') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        if (b.etapa !== undefined && !etapas.includes(b.etapa)) {
          return fallo(res, 422, `etapa debe ser una de: ${etapas.join(', ')}.`);
        }
        const oportunidad = await actualizarOportunidad(seg[1], {
          nombre: b.nombre, contactoId: b.contactoId || b.contacto_id,
          valorEstimado: b.valorEstimado !== undefined ? Number(b.valorEstimado) : undefined,
          etapa: b.etapa, notas: b.notas,
          probabilidad: b.probabilidad !== undefined ? Number(b.probabilidad) : undefined,
          moneda: b.moneda, fechaCierre: b.fechaCierre, responsable: b.responsable,
          producto: b.producto, motivoPerdida: b.motivoPerdida,
        });
        if (!oportunidad) return fallo(res, 404, 'Oportunidad no encontrada.');
        sendJson(res, 200, { data: oportunidad });
        return;
      }
    }

    // ---------- Tareas ----------
    if (seg[0] === 'tareas') {
      if (seg.length === 1 && req.method === 'GET') {
        const datos = await listarTareas(url.searchParams.get('estado') || undefined);
        sendJson(res, 200, { data: datos });
        return;
      }
      if (seg.length === 1 && req.method === 'POST') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const titulo = String(b.titulo || '').trim();
        if (!titulo) return fallo(res, 422, 'El campo titulo es obligatorio.');
        const tarea = await crearTarea({
          titulo,
          descripcion: typeof b.descripcion === 'string' ? b.descripcion : undefined,
          contactoId: b.contactoId || b.contacto_id || null,
          oportunidadId: b.oportunidadId || b.oportunidad_id || null,
          conversacionId: b.conversacionId || b.conversacion_id || null,
          prioridad: ['baja', 'media', 'alta'].includes(b.prioridad) ? b.prioridad : 'media',
          asignadoNombre: typeof b.asignadoNombre === 'string' ? b.asignadoNombre : undefined,
          fechaVencimiento: typeof b.fechaVencimiento === 'string' ? b.fechaVencimiento : null,
        });
        sendJson(res, 201, { data: tarea });
        return;
      }
      if (seg.length === 2 && req.method === 'GET') {
        const lista = await listarTareas(undefined, 500);
        const tarea = lista.find((t) => t.id === seg[1]);
        if (!tarea) return fallo(res, 404, 'Tarea no encontrada.');
        sendJson(res, 200, { data: tarea });
        return;
      }
      if (seg.length === 2 && req.method === 'PATCH') {
        const b = (await leerJson<Cuerpo>(req)) ?? {};
        const tarea = await actualizarTarea(seg[1], {
          titulo: b.titulo, descripcion: b.descripcion, estado: b.estado,
          prioridad: b.prioridad, asignadoNombre: b.asignadoNombre || b.asignado_nombre,
          fechaVencimiento: b.fechaVencimiento,
        });
        if (!tarea) return fallo(res, 404, 'Tarea no encontrada.');
        sendJson(res, 200, { data: tarea });
        return;
      }
    }

    fallo(res, 404, `Ruta no encontrada: ${req.method} /api/v1/${seg.join('/')}`, 'ruta_no_encontrada');
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    const status = esDuplicado(err) ? 409 : 500;
    fallo(res, status, detalle, esDuplicado(err) ? 'duplicado' : 'error_interno');
  }
}
