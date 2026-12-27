/**
 * Nexo CRM — Servidor MCP local (stdio) puente hacia el MCP remoto.
 *
 * Uso con Claude Desktop / Claude Code / cualquier cliente MCP:
 *   node mcp-server/server.mjs
 * Variables de entorno:
 *   CRM_MCP_URL   (defecto: https://nexo-crm-woad.vercel.app/api/mcp)
 *   CRM_API_KEY   (la misma clave configurada en Vercel; obligatoria)
 *
 * stdout queda reservado SOLO para el protocolo MCP; los avisos van a stderr.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const MCP_URL = process.env.CRM_MCP_URL || 'https://nexo-crm-woad.vercel.app/api/mcp';
const API_KEY = process.env.CRM_API_KEY || process.env.CRM_MCP_API_KEY || '';

async function llamarRemoto(nombre, args) {
  if (!API_KEY) {
    throw new Error('Falta CRM_API_KEY en el entorno del servidor MCP local. Configúrala igual que en Vercel.');
  }
  const resp = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: nombre, arguments: args || {} },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const datos = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(`MCP remoto respondió ${resp.status}: ${JSON.stringify(datos).slice(0, 300)}`);
  }
  const texto = datos.result?.content?.[0]?.text || '';
  if (datos.result?.isError) throw new Error(texto || 'Error en la herramienta remota.');
  return texto;
}

const envoltura = (nombre) => async (args) => {
  const texto = await llamarRemoto(nombre, args);
  return { content: [{ type: 'text', text: texto }] };
};

const server = new McpServer({ name: 'nexo-crm', version: '0.1.0' });

server.tool('crm_resumen', 'Indicadores generales del CRM (contactos, conversaciones por estado, oportunidades activas y valor total).', {}, envoltura('crm_resumen'));
server.tool('crm_buscar_contactos', 'Busca contactos por nombre, empresa o correo.', {
  busqueda: z.string().optional(), canal: z.string().optional(), limite: z.number().optional(),
}, envoltura('crm_buscar_contactos'));
server.tool('crm_obtener_contacto', 'Obtiene un contacto por id.', { id: z.string() }, envoltura('crm_obtener_contacto'));
server.tool('crm_crear_contacto', 'Crea un contacto nuevo.', {
  nombreCompleto: z.string(), correo: z.string(), telefono: z.string().optional(),
  empresa: z.string(), canalOrigen: z.string(),
  etiquetas: z.array(z.string()).optional(), notas: z.string().optional(),
}, envoltura('crm_crear_contacto'));
server.tool('crm_actualizar_contacto', 'Actualiza un contacto existente por id.', {
  id: z.string(), nombreCompleto: z.string().optional(), correo: z.string().optional(),
  telefono: z.string().optional(), empresa: z.string().optional(), canalOrigen: z.string().optional(), notas: z.string().optional(),
}, envoltura('crm_actualizar_contacto'));
server.tool('crm_listar_conversaciones', 'Lista conversaciones recientes con filtros opcionales de estado/canal.', {
  estado: z.string().optional(), canal: z.string().optional(), limite: z.number().optional(),
}, envoltura('crm_listar_conversaciones'));
server.tool('crm_obtener_conversacion', 'Obtiene una conversación con su historial completo por id.', { id: z.string() }, envoltura('crm_obtener_conversacion'));
server.tool('crm_responder_conversacion', 'Agrega un mensaje del agente a una conversación.', {
  conversacionId: z.string(), texto: z.string(),
}, envoltura('crm_responder_conversacion'));
server.tool('crm_actualizar_conversacion', 'Cambia el estado y/o prioridad de una conversación.', {
  id: z.string(),
  estado: z.enum(['abierta', 'pendiente', 'resuelta']).optional(),
  prioridad: z.enum(['baja', 'media', 'alta']).optional(),
}, envoltura('crm_actualizar_conversacion'));
server.tool('crm_listar_oportunidades', 'Lista oportunidades comerciales, filtro opcional por etapa.', {
  etapa: z.string().optional(),
}, envoltura('crm_listar_oportunidades'));
server.tool('crm_crear_oportunidad', 'Crea una oportunidad comercial.', {
  nombre: z.string(), contactoId: z.string(), valorEstimado: z.number(),
  etapa: z.string().optional(), notas: z.string().optional(),
}, envoltura('crm_crear_oportunidad'));
server.tool('crm_cambiar_etapa_oportunidad', 'Mueve una oportunidad a otra etapa del pipeline.', {
  id: z.string(), etapa: z.enum(['nuevo', 'contactado', 'calificado', 'cotizacion', 'negociacion', 'ganado', 'perdido']),
}, envoltura('crm_cambiar_etapa_oportunidad'));
server.tool('crm_listar_tareas', 'Lista tareas de seguimiento (filtro opcional por estado).', {
  estado: z.string().optional(),
}, envoltura('crm_listar_tareas'));
server.tool('crm_crear_tarea', 'Crea una tarea de seguimiento.', {
  titulo: z.string(), descripcion: z.string().optional(), contactoId: z.string().optional(),
  prioridad: z.enum(['baja', 'media', 'alta']).optional(), asignadoNombre: z.string().optional(),
  fechaVencimiento: z.string().optional(),
}, envoltura('crm_crear_tarea'));

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[nexo-crm-mcp] listo (stdio) -> ${MCP_URL}`);
