import {
  actualizarContacto,
  actualizarConversacion,
  actualizarOportunidad,
  buscarContactos,
  crearContacto,
  crearOportunidad,
  crearTarea,
  listarConversaciones,
  listarOportunidades,
  listarTareas,
  obtenerContacto,
  obtenerConversacion,
  registrarMensajeAgente,
  resumenMetricas,
} from './_lib/crmServer.js';
import {
  aplicarCors,
  leerJson,
  requiereApiKey,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

/**
 * Servidor MCP remoto (HTTP, JSON-RPC 2.0) — Nexo CRM.
 * Endpoint: POST /api/mcp   (Authorization: Bearer <CRM_API_KEY>)
 *
 * Implementa el subconjunto del protocolo MCP:
 * initialize, ping, tools/list, tools/call, resources/list, resources/read, prompts/list.
 * Para Claude Desktop/Code y otros clientes que usan stdio, ver mcp-server/server.mjs
 * (puente stdio -> este endpoint).
 */

interface Herramienta {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const texto = (extra: Record<string, string>) => ({
  type: 'object',
  properties: Object.fromEntries(
    Object.entries(extra).map(([k, v]) => [k, { type: v.startsWith('enum:') ? 'string' : v, ...(v.startsWith('enum:') ? { enum: v.slice(5).split('|') } : {}) }]),
  ),
  required: [] as string[],
});

const HERRAMIENTAS: Herramienta[] = [
  { name: 'crm_resumen', description: 'Indicadores generales del CRM: contactos, conversaciones por estado, oportunidades activas y su valor total.', inputSchema: texto({}) },
  { name: 'crm_buscar_contactos', description: 'Busca contactos por nombre, empresa o correo. Filtros opcionales: busqueda, canal, limite.', inputSchema: texto({ busqueda: 'string', canal: 'string', limite: 'number' }) },
  { name: 'crm_obtener_contacto', description: 'Obtiene un contacto por su id.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'crm_crear_contacto', description: 'Crea un contacto nuevo (nombreCompleto, correo, empresa y canalOrigen obligatorios).', inputSchema: { type: 'object', properties: { nombreCompleto: { type: 'string' }, correo: { type: 'string' }, telefono: { type: 'string' }, empresa: { type: 'string' }, canalOrigen: { type: 'string' }, etiquetas: { type: 'array', items: { type: 'string' } }, notas: { type: 'string' } }, required: ['nombreCompleto', 'correo', 'empresa', 'canalOrigen'] } },
  { name: 'crm_actualizar_contacto', description: 'Actualiza campos de un contacto existente por id.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, nombreCompleto: { type: 'string' }, correo: { type: 'string' }, telefono: { type: 'string' }, empresa: { type: 'string' }, canalOrigen: { type: 'string' }, notas: { type: 'string' } }, required: ['id'] } },
  { name: 'crm_listar_conversaciones', description: 'Lista conversaciones recientes. Filtros: estado (abierta|pendiente|resuelta), canal, limite.', inputSchema: texto({ estado: 'string', canal: 'string', limite: 'number' }) },
  { name: 'crm_obtener_conversacion', description: 'Obtiene una conversación con su historial completo por id.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'crm_responder_conversacion', description: 'Agrega un mensaje del agente a una conversación (se guarda en el CRM; el envío a la plataforma lo intenta /api/channels/send).', inputSchema: { type: 'object', properties: { conversacionId: { type: 'string' }, texto: { type: 'string' } }, required: ['conversacionId', 'texto'] } },
  { name: 'crm_actualizar_conversacion', description: 'Cambia el estado y/o la prioridad de una conversación.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, estado: { type: 'string', enum: ['abierta', 'pendiente', 'resuelta'] }, prioridad: { type: 'string', enum: ['baja', 'media', 'alta'] } }, required: ['id'] } },
  { name: 'crm_listar_oportunidades', description: 'Lista oportunidades comerciales. Filtro opcional: etapa.', inputSchema: texto({ etapa: 'string' }) },
  { name: 'crm_crear_oportunidad', description: 'Crea una oportunidad comercial (nombre, contactoId y valorEstimado obligatorios).', inputSchema: { type: 'object', properties: { nombre: { type: 'string' }, contactoId: { type: 'string' }, valorEstimado: { type: 'number' }, etapa: { type: 'string' }, notas: { type: 'string' } }, required: ['nombre', 'contactoId', 'valorEstimado'] } },
  { name: 'crm_cambiar_etapa_oportunidad', description: 'Mueve una oportunidad a otra etapa del pipeline.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, etapa: { type: 'string', enum: ['nuevo', 'contactado', 'calificado', 'cotizacion', 'negociacion', 'ganado', 'perdido'] } }, required: ['id', 'etapa'] } },
  { name: 'crm_listar_tareas', description: 'Lista tareas de seguimiento (filtro opcional por estado).', inputSchema: texto({ estado: 'string' }) },
  { name: 'crm_crear_tarea', description: 'Crea una tarea de seguimiento con título obligatorio.', inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, descripcion: { type: 'string' }, contactoId: { type: 'string' }, prioridad: { type: 'string', enum: ['baja', 'media', 'alta'] }, asignadoNombre: { type: 'string' }, fechaVencimiento: { type: 'string' } }, required: ['titulo'] } },
];

async function ejecutarHerramienta(nombre: string, args: Record<string, any>): Promise<unknown> {
  switch (nombre) {
    case 'crm_resumen':
      return resumenMetricas();
    case 'crm_buscar_contactos':
      return buscarContactos(args.busqueda ? String(args.busqueda) : undefined, args.canal ? String(args.canal) : undefined, Math.min(100, Number(args.limite) || 20));
    case 'crm_obtener_contacto': {
      const c = await obtenerContacto(String(args.id));
      if (!c) throw new Error('Contacto no encontrado.');
      return c;
    }
    case 'crm_crear_contacto':
      return crearContacto({
        nombreCompleto: String(args.nombreCompleto), correo: String(args.correo),
        telefono: args.telefono ? String(args.telefono) : undefined,
        empresa: String(args.empresa), canalOrigen: args.canalOrigen as never,
        etiquetas: Array.isArray(args.etiquetas) ? args.etiquetas.map(String) : undefined,
        notas: typeof args.notas === 'string' ? args.notas : undefined,
      });
    case 'crm_actualizar_contacto': {
      const actualizado = await actualizarContacto(String(args.id), {
        nombreCompleto: args.nombreCompleto, correo: args.correo,
        telefono: args.telefono !== undefined ? String(args.telefono) : undefined,
        empresa: args.empresa, canalOrigen: args.canalOrigen, notas: args.notas,
      });
      if (!actualizado) throw new Error('Contacto no encontrado.');
      return actualizado;
    }
    case 'crm_listar_conversaciones':
      return listarConversaciones({
        estado: args.estado ? String(args.estado) : undefined,
        canal: args.canal ? String(args.canal) : undefined,
        limite: Math.min(100, Number(args.limite) || 20),
      });
    case 'crm_obtener_conversacion': {
      const conv = await obtenerConversacion(String(args.id));
      if (!conv) throw new Error('Conversación no encontrada.');
      return conv;
    }
    case 'crm_responder_conversacion': {
      await registrarMensajeAgente(String(args.conversacionId), String(args.texto));
      return obtenerConversacion(String(args.conversacionId));
    }
    case 'crm_actualizar_conversacion': {
      const conv = await actualizarConversacion(String(args.id), {
        estado: args.estado ? String(args.estado) : undefined,
        prioridad: args.prioridad ? String(args.prioridad) : undefined,
      });
      if (!conv) throw new Error('Conversación no encontrada.');
      return conv;
    }
    case 'crm_listar_oportunidades':
      return listarOportunidades(args.etapa ? String(args.etapa) : undefined);
    case 'crm_crear_oportunidad':
      return crearOportunidad({
        nombre: String(args.nombre), contactoId: String(args.contactoId),
        valorEstimado: Number(args.valorEstimado),
        etapa: (args.etapa as never) || 'nuevo',
        notas: typeof args.notas === 'string' ? args.notas : undefined,
      });
    case 'crm_cambiar_etapa_oportunidad': {
      const opp = await actualizarOportunidad(String(args.id), { etapa: args.etapa });
      if (!opp) throw new Error('Oportunidad no encontrada.');
      return opp;
    }
    case 'crm_listar_tareas':
      return listarTareas(args.estado ? String(args.estado) : undefined);
    case 'crm_crear_tarea':
      return crearTarea({
        titulo: String(args.titulo),
        descripcion: typeof args.descripcion === 'string' ? args.descripcion : undefined,
        contactoId: args.contactoId ? String(args.contactoId) : null,
        prioridad: typeof args.prioridad === 'string' ? args.prioridad : undefined,
        asignadoNombre: typeof args.asignadoNombre === 'string' ? args.asignadoNombre : undefined,
        fechaVencimiento: typeof args.fechaVencimiento === 'string' ? args.fechaVencimiento : null,
      });
    default:
      throw new Error(`Herramienta desconocida: ${nombre}`);
  }
}

interface JsonRpc {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  if (req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      servicio: 'nexo-crm-mcp',
      transporte: 'HTTP JSON-RPC 2.0 (POST)',
      autenticacion: 'Authorization: Bearer <CRM_API_KEY>',
      herramientas: HERRAMIENTAS.map((h) => h.name),
    });
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Método no permitido (usa POST).' } });
    return;
  }
  if (!requiereApiKey(req, res)) return;

  let rpc: JsonRpc;
  try {
    rpc = await leerJson<JsonRpc>(req);
  } catch {
    sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido.' } });
    return;
  }

  const id = rpc.id ?? null;
  const ok = (result: unknown) => sendJson(res, 200, { jsonrpc: '2.0', id, result });
  const falloRpc = (code: number, message: string) =>
    sendJson(res, 200, { jsonrpc: '2.0', id, error: { code, message } });

  try {
    switch (rpc.method) {
      case 'initialize':
        ok({
          protocolVersion: rpc.params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'nexo-crm', version: '0.1.0' },
          instructions:
            'MCP de Nexo CRM. Úsalo para consultar y operar contactos, conversaciones y oportunidades. La clave se configura en el servidor (CRM_API_KEY).',
        });
        return;
      case 'ping':
        ok({});
        return;
      case 'tools/list':
        ok({ tools: HERRAMIENTAS });
        return;
      case 'tools/call': {
        const nombre = String(rpc.params?.name || '');
        const args = (rpc.params?.arguments ?? {}) as Record<string, any>;
        try {
          const datos = await ejecutarHerramienta(nombre, args);
          ok({
            content: [{ type: 'text', text: JSON.stringify(datos, null, 2) }],
            structuredContent: datos,
          });
        } catch (err) {
          ok({
            content: [{ type: 'text', text: err instanceof Error ? err.message : 'Error en la herramienta.' }],
            isError: true,
          });
        }
        return;
      }
      case 'resources/list':
        ok({
          resources: [
            { uri: 'crm://metricas', name: 'Métricas generales del CRM', mimeType: 'application/json' },
          ],
        });
        return;
      case 'resources/read': {
        const uri = String(rpc.params?.uri || '');
        if (uri !== 'crm://metricas') {
          falloRpc(-32602, `Recurso desconocido: ${uri}`);
          return;
        }
        const metricas = await resumenMetricas();
        ok({
          contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(metricas, null, 2) }],
        });
        return;
      }
      case 'prompts/list':
        ok({ prompts: [] });
        return;
      default:
        if (typeof rpc.method === 'string' && rpc.method.startsWith('notifications/')) {
          res.statusCode = 204;
          res.end();
          return;
        }
        falloRpc(-32601, `Método no encontrado: ${rpc.method}`);
    }
  } catch (err) {
    falloRpc(-32603, err instanceof Error ? err.message : 'Error interno.');
  }
}
