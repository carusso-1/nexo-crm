import type {
  Contact,
  Conversation,
  Opportunity,
  OpportunityStage,
} from '../../src/types/models.js';
import { despacharEventoN8n } from './n8n.js';
import { clienteServidor } from './supabaseServer.js';

/**
 * Lógica de negocio del CRM para el servidor (webhooks, API REST, MCP, chatbot).
 * Opera con el cliente de servicio (o anon en demo) y notifica a n8n.
 */

export type Proveedor =
  | 'WhatsApp'
  | 'Instagram'
  | 'Facebook'
  | 'Telegram'
  | 'Página web'
  | 'n8n';

export interface Metricas {
  contactos: number;
  conversacionesAbiertas: number;
  conversacionesPendientes: number;
  conversacionesResueltas: number;
  oportunidadesActivas: number;
  valorOportunidadesActivas: number;
  porEtapa: { etapa: OpportunityStage; cantidad: number; valor: number }[];
}

interface ContactoRow {
  id: string; nombre_completo: string; correo: string; telefono: string | null;
  empresa: string; empresa_id?: string | null; canal_origen: string; etiquetas: string[] | null;
  notas: string; responsable?: string | null;
  campos_personalizados?: Record<string, unknown> | null; fecha_registro: string;
}
interface ConversacionRow {
  id: string; contacto_id: string; canal: string; estado: string;
  prioridad: string; etiquetas: string[] | null;
  modo_control?: string | null; categoria?: string | null;
  resumen_ia?: string | null; agente_responsable?: string | null;
  fecha_ultimo_mensaje: string;
}
interface OportunidadRow {
  id: string; nombre: string; contacto_id: string;
  valor_estimado: number | string; etapa: string; notas: string;
  probabilidad?: number | null; moneda?: string | null; fecha_cierre?: string | null;
  responsable?: string | null; producto?: string | null; motivo_perdida?: string | null;
  fecha_creacion: string;
}

function aCampos(valor: Record<string, unknown> | null | undefined): Record<string, string> {
  if (!valor || typeof valor !== 'object') return {};
  const salida: Record<string, string> = {};
  for (const [k, v] of Object.entries(valor)) salida[k] = typeof v === 'string' ? v : JSON.stringify(v);
  return salida;
}

const aContacto = (r: ContactoRow): Contact => ({
  id: r.id, nombreCompleto: r.nombre_completo, correo: r.correo,
  telefono: r.telefono ?? undefined, empresa: r.empresa, empresaId: r.empresa_id ?? undefined,
  canalOrigen: r.canal_origen as Contact['canalOrigen'],
  etiquetas: r.etiquetas ?? [], notas: r.notas, responsable: r.responsable ?? '',
  camposPersonalizados: aCampos(r.campos_personalizados), fechaRegistro: r.fecha_registro,
});

/**
 * Workspace de operación del servidor (webhooks/API/MCP en modo demo
 * single-tenant): CRM_DEFAULT_WORKSPACE_ID o el workspace más antiguo.
 */
let workspaceCache: string | undefined;
export async function workspacePorDefecto(): Promise<string> {
  const delEnv = process.env.CRM_DEFAULT_WORKSPACE_ID;
  if (delEnv) return delEnv;
  if (workspaceCache) return workspaceCache;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const db = clienteServidor();
    const { data, error } = await db.from('workspaces').select('id')
      .order('fecha_creacion', { ascending: true }).limit(1).maybeSingle();
    asegurarOk(error, 'Obtener workspace');
    if (data) {
      workspaceCache = (data as { id: string }).id;
      return workspaceCache;
    }
  }
  // Sin service role (demo aún no migrada en Vercel): el workspace demo
  // creado por la migración 20261227120000. Las consultas posteriores
  // con clave pública respetan RLS: lo que no se pueda leer degradará
  // a respuestas locales vacías en vez de romper el endpoint.
  workspaceCache = '020b97b5-381f-4731-af69-904a3aaf898e';
  return workspaceCache;
}

export async function registrarEventoWebhook(
  proveedor: string,
  claveEvento: string,
  tipo: string,
  payload: unknown,
): Promise<boolean> {
  try {
    const db = clienteServidor();
    const workspaceId = await workspacePorDefecto().catch(() => null);
    const { error } = await db.from('webhook_events').insert({
      workspace_id: workspaceId,
      proveedor,
      clave_evento: claveEvento,
      tipo,
      payload: payload as object,
      procesado: true,
    });
    if (error?.code === '23505') return false;
    if (error) return true;
    return true;
  } catch {
    return true;
  }
}

const aOportunidad = (r: OportunidadRow): Opportunity => ({
  id: r.id, nombre: r.nombre, contactoId: r.contacto_id,
  valorEstimado: Number(r.valor_estimado), etapa: r.etapa as OpportunityStage,
  notas: r.notas, probabilidad: r.probabilidad ?? undefined, moneda: r.moneda ?? 'MXN',
  fechaCierre: r.fecha_cierre ?? undefined, responsable: r.responsable ?? '',
  producto: r.producto ?? '', motivoPerdida: r.motivo_perdida ?? '',
  fechaCreacion: r.fecha_creacion,
});

function aConversacion(fila: ConversacionRow, mensajes: Conversation['mensajes']): Conversation {
  return {
    id: fila.id, contactoId: fila.contacto_id, canal: fila.canal as Conversation['canal'],
    estado: fila.estado as Conversation['estado'], prioridad: fila.prioridad as Conversation['prioridad'],
    etiquetas: fila.etiquetas ?? [],
    modoControl: (fila.modo_control as Conversation['modoControl']) ?? 'copiloto',
    categoria: fila.categoria ?? undefined, resumenIa: fila.resumen_ia ?? '',
    agenteResponsable: fila.agente_responsable ?? '',
    fechaUltimoMensaje: fila.fecha_ultimo_mensaje, mensajes,
  };
}

export function asegurarOk(error: { message: string; code?: string } | null, contexto: string): void {
  if (error) {
    const e = new Error(`${contexto}: ${error.message}`) as Error & { code?: string };
    e.code = error.code;
    throw e;
  }
}

export async function resumenMetricas(workspaceId?: string): Promise<Metricas> {
  const db = clienteServidor();
  const ws = workspaceId ?? (await workspacePorDefecto());
  const [contactos, abiertas, pendientes, resueltas, oportunidades] = await Promise.all([
    db.from('contactos').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
    db.from('conversaciones').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('estado', 'abierta'),
    db.from('conversaciones').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('estado', 'pendiente'),
    db.from('conversaciones').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('estado', 'resuelta'),
    db.from('oportunidades').select('etapa, valor_estimado').eq('workspace_id', ws),
  ]);
  asegurarOk(contactos.error, 'Contar contactos');
  asegurarOk(oportunidades.error, 'Leer oportunidades');

  const etapas: OpportunityStage[] = ['nuevo', 'contactado', 'calificado', 'cotizacion', 'negociacion', 'ganado', 'perdido'];
  const porEtapa = etapas.map((etapa) => {
    const lista = ((oportunidades.data ?? []) as OportunidadRow[]).filter((o) => o.etapa === etapa);
    return { etapa, cantidad: lista.length, valor: lista.reduce((s, o) => s + Number(o.valor_estimado), 0) };
  });
  const activas = porEtapa.filter((p) => p.etapa !== 'ganado' && p.etapa !== 'perdido');

  return {
    contactos: contactos.count ?? 0,
    conversacionesAbiertas: abiertas.count ?? 0,
    conversacionesPendientes: pendientes.count ?? 0,
    conversacionesResueltas: resueltas.count ?? 0,
    oportunidadesActivas: activas.reduce((s, p) => s + p.cantidad, 0),
    valorOportunidadesActivas: activas.reduce((s, p) => s + p.valor, 0),
    porEtapa,
  };
}

export async function buscarContactos(
  termino: string | undefined,
  canal: string | undefined,
  limite = 20,
): Promise<Contact[]> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  let q = db.from('contactos').select('*').eq('workspace_id', ws).order('fecha_registro', { ascending: false }).limit(limite);
  if (canal) q = q.eq('canal_origen', canal);
  if (termino && termino.trim()) {
    const t = `%${termino.trim()}%`;
    q = q.or(`nombre_completo.ilike.${t},empresa.ilike.${t},correo.ilike.${t}`);
  }
  const { data, error } = await q;
  asegurarOk(error, 'Buscar contactos');
  return ((data ?? []) as ContactoRow[]).map(aContacto);
}

export async function obtenerContacto(id: string): Promise<Contact | null> {
  const db = clienteServidor();
  const { data, error } = await db.from('contactos').select('*').eq('id', id).maybeSingle();
  asegurarOk(error, 'Leer contacto');
  return data ? aContacto(data as ContactoRow) : null;
}

export async function buscarContactoPorCorreo(correo: string): Promise<Contact | null> {
  const db = clienteServidor();
  const { data, error } = await db
    .from('contactos').select('*').ilike('correo', correo.trim()).maybeSingle();
  asegurarOk(error, 'Buscar contacto por correo');
  return data ? aContacto(data as ContactoRow) : null;
}

export async function crearContacto(datos: {
  nombreCompleto: string; correo: string; telefono?: string; empresa: string;
  empresaId?: string;
  canalOrigen: Contact['canalOrigen']; etiquetas?: string[]; notas?: string;
  responsable?: string; camposPersonalizados?: Record<string, string>;
}): Promise<Contact> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  const { data, error } = await db.from('contactos').insert({
    workspace_id: ws,
    nombre_completo: datos.nombreCompleto,
    correo: datos.correo,
    telefono: datos.telefono?.trim() ? datos.telefono.trim() : null,
    empresa: datos.empresa,
    empresa_id: datos.empresaId ?? null,
    canal_origen: datos.canalOrigen,
    etiquetas: datos.etiquetas ?? [],
    notas: datos.notas ?? '',
    responsable: datos.responsable ?? '',
    campos_personalizados: datos.camposPersonalizados ?? {},
  }).select('*').single();
  asegurarOk(error, 'Crear contacto');
  const contacto = aContacto(data as ContactoRow);
  void despacharEventoN8n('contacto.creado', { contacto });
  return contacto;
}

export async function actualizarContacto(
  id: string,
  datos: Partial<{
    nombreCompleto: string; correo: string; telefono: string | null;
    empresa: string; empresaId: string | null; canalOrigen: string; etiquetas: string[]; notas: string;
    responsable: string; camposPersonalizados: Record<string, string>;
  }>,
): Promise<Contact | null> {
  const db = clienteServidor();
  const fila: Record<string, unknown> = {};
  if (datos.nombreCompleto !== undefined) fila.nombre_completo = datos.nombreCompleto;
  if (datos.correo !== undefined) fila.correo = datos.correo;
  if (datos.telefono !== undefined) fila.telefono = datos.telefono;
  if (datos.empresa !== undefined) fila.empresa = datos.empresa;
  if (datos.empresaId !== undefined) fila.empresa_id = datos.empresaId;
  if (datos.canalOrigen !== undefined) fila.canal_origen = datos.canalOrigen;
  if (datos.etiquetas !== undefined) fila.etiquetas = datos.etiquetas;
  if (datos.notas !== undefined) fila.notas = datos.notas;
  if (datos.responsable !== undefined) fila.responsable = datos.responsable;
  if (datos.camposPersonalizados !== undefined) fila.campos_personalizados = datos.camposPersonalizados;
  const { data, error } = await db.from('contactos').update(fila).eq('id', id).select('*').maybeSingle();
  asegurarOk(error, 'Actualizar contacto');
  return data ? aContacto(data as ContactoRow) : null;
}

// ---------- Identidades externas ----------
export async function buscarContactoPorIdentidad(
  proveedor: Proveedor,
  idExterno: string,
): Promise<Contact | null> {
  const db = clienteServidor();
  const { data, error } = await db
    .from('identidades_externas').select('contacto_id')
    .eq('proveedor', proveedor).eq('id_externo', idExterno).maybeSingle();
  asegurarOk(error, 'Buscar identidad externa');
  if (!data) return null;
  return obtenerContacto((data as { contacto_id: string }).contacto_id);
}

export async function registrarIdentidad(
  proveedor: Proveedor,
  idExterno: string,
  contactoId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const db = clienteServidor();
  const { data: contactoFila } = await db.from('contactos').select('workspace_id').eq('id', contactoId).maybeSingle();
  const ws = (contactoFila as { workspace_id?: string } | null)?.workspace_id ?? (await workspacePorDefecto());
  const { error } = await db.from('identidades_externas').upsert(
    { workspace_id: ws, proveedor, id_externo: idExterno, contacto_id: contactoId, metadata },
    { onConflict: 'proveedor,id_externo' },
  );
  asegurarOk(error, 'Registrar identidad externa');
}

/**
 * Localiza (o crea) el contacto para un mensaje entrante de un canal.
 */
export async function asegurarContactoExterno(entrada: {
  proveedor: Proveedor;
  idExterno: string;
  nombre?: string;
  correo?: string;
  telefono?: string;
  empresa?: string;
}): Promise<Contact> {
  const porIdentidad = await buscarContactoPorIdentidad(entrada.proveedor, entrada.idExterno);
  if (porIdentidad) return porIdentidad;

  let contacto = entrada.correo ? await buscarContactoPorCorreo(entrada.correo) : null;
  if (!contacto) {
    const nombreBase = entrada.nombre?.trim() || `${entrada.proveedor} ${entrada.idExterno}`;
    contacto = await crearContacto({
      nombreCompleto: nombreBase.slice(0, 120),
      correo: entrada.correo?.trim().toLowerCase() || `sin-correo+${entrada.proveedor.toLowerCase().replace(/[^a-z]/g, '')}-${entrada.idExterno.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}@nexocrm.local`,
      telefono: entrada.telefono,
      empresa: entrada.empresa?.trim() || entrada.proveedor,
      canalOrigen: entrada.proveedor === 'n8n' ? 'Referido' : entrada.proveedor,
      etiquetas: [entrada.proveedor.toLowerCase()],
      notas: `Contacto creado automáticamente por la integración de ${entrada.proveedor} (id externo ${entrada.idExterno}).`,
    });
  }
  await registrarIdentidad(entrada.proveedor, entrada.idExterno, contacto.id);
  return contacto;
}

// ---------- Conversaciones y mensajes ----------
export async function obtenerConversacionActiva(
  contactoId: string,
  canal: string,
): Promise<Conversation | null> {
  const db = clienteServidor();
  const { data, error } = await db.from('conversaciones').select('*')
    .eq('contacto_id', contactoId).eq('canal', canal)
    .in('estado', ['abierta', 'pendiente'])
    .order('fecha_ultimo_mensaje', { ascending: false }).limit(1).maybeSingle();
  asegurarOk(error, 'Buscar conversación activa');
  if (!data) return null;
  const fila = data as ConversacionRow;
  const { data: mensajes } = await db.from('mensajes').select('*')
    .eq('conversacion_id', fila.id).order('fecha_hora', { ascending: true });
  return aConversacion(fila, ((mensajes ?? []) as { id: string; remitente: string; texto: string; fecha_hora: string; origen?: string; estado?: string }[])
    .map((m) => ({
      id: m.id, remitente: m.remitente as 'contacto' | 'agente', texto: m.texto, fechaHora: m.fecha_hora,
      origen: (m.origen as 'humano' | 'ia' | 'sistema') ?? 'humano',
      estado: (m.estado as 'enviado' | 'borrador' | 'descartado') ?? 'enviado',
    })));
}

export async function obtenerOCrearConversacion(
  contactoId: string,
  canal: Proveedor | string,
  prioridad: 'baja' | 'media' | 'alta' = 'media',
): Promise<Conversation> {
  const activa = await obtenerConversacionActiva(contactoId, canal);
  if (activa) return activa;
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  const { data, error } = await db.from('conversaciones').insert({
    workspace_id: ws, contacto_id: contactoId, canal, estado: 'abierta', prioridad, etiquetas: [], modo_control: 'copiloto',
  }).select('*').single();
  asegurarOk(error, 'Crear conversación');
  const fila = data as ConversacionRow;
  const conversacion: Conversation = aConversacion(fila, []);
  void despacharEventoN8n('conversacion.creada', { conversacion });
  return conversacion;
}

export async function registrarMensajeEntrante(
  conversacionId: string,
  texto: string,
  idExternoMensaje?: string,
): Promise<boolean> {
  const db = clienteServidor();
  if (idExternoMensaje) {
    const { data: previo } = await db.from('mensajes').select('id')
      .eq('conversacion_id', conversacionId).eq('id_externo', idExternoMensaje).maybeSingle();
    if (previo) return false; // duplicado de webhook: no registrar otra vez
  }
  const { error } = await db.from('mensajes').insert({
    conversacion_id: conversacionId, remitente: 'contacto', texto,
    origen: 'humano', estado: 'enviado', id_externo: idExternoMensaje ?? null,
  });
  if (error?.code === '23505') return false;
  asegurarOk(error, 'Registrar mensaje entrante');
  void despacharEventoN8n('mensaje.recibido', {
    conversacionId, texto, idExternoMensaje: idExternoMensaje ?? null,
  });
  return true;
}

export async function listarConversaciones(filtros: {
  estado?: string; canal?: string; limite?: number;
}): Promise<Conversation[]> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  let q = db.from('conversaciones').select('*').eq('workspace_id', ws)
    .order('fecha_ultimo_mensaje', { ascending: false }).limit(filtros.limite ?? 20);
  if (filtros.estado) q = q.eq('estado', filtros.estado);
  if (filtros.canal) q = q.eq('canal', filtros.canal);
  const { data, error } = await q;
  asegurarOk(error, 'Listar conversaciones');
  const filas = (data ?? []) as ConversacionRow[];
  const salida: Conversation[] = [];
  for (const fila of filas) {
    const { data: mensajes } = await db.from('mensajes').select('*')
      .eq('conversacion_id', fila.id).order('fecha_hora', { ascending: true });
    salida.push(aConversacion(fila, ((mensajes ?? []) as { id: string; remitente: string; texto: string; fecha_hora: string; origen?: string; estado?: string }[])
      .map((m) => ({
        id: m.id, remitente: m.remitente as 'contacto' | 'agente', texto: m.texto, fechaHora: m.fecha_hora,
        origen: (m.origen as 'humano' | 'ia' | 'sistema') ?? 'humano',
        estado: (m.estado as 'enviado' | 'borrador' | 'descartado') ?? 'enviado',
      }))));
  }
  return salida;
}

export async function obtenerConversacion(id: string): Promise<Conversation | null> {
  const lista = await listarConversaciones({ limite: 500 });
  return lista.find((c) => c.id === id) ?? null;
}

export async function actualizarConversacion(
  id: string,
  cambios: {
    estado?: string; prioridad?: string; modoControl?: string; categoria?: string;
    resumenIa?: string; agenteResponsable?: string; etiquetas?: string[];
  },
): Promise<Conversation | null> {
  const db = clienteServidor();
  const fila: Record<string, unknown> = {};
  if (cambios.estado) fila.estado = cambios.estado;
  if (cambios.prioridad) fila.prioridad = cambios.prioridad;
  if (cambios.modoControl) fila.modo_control = cambios.modoControl;
  if (cambios.categoria !== undefined) fila.categoria = cambios.categoria || null;
  if (cambios.resumenIa !== undefined) fila.resumen_ia = cambios.resumenIa;
  if (cambios.agenteResponsable !== undefined) fila.agente_responsable = cambios.agenteResponsable;
  if (cambios.etiquetas !== undefined) fila.etiquetas = cambios.etiquetas;
  if (Object.keys(fila).length > 0) {
    const { error } = await db.from('conversaciones').update(fila).eq('id', id);
    asegurarOk(error, 'Actualizar conversación');
  }
  const actualizada = await obtenerConversacion(id);
  if (actualizada) void despacharEventoN8n('conversacion.actualizada', { conversacion: actualizada });
  return actualizada;
}

export async function registrarMensajeAgente(
  conversacionId: string, texto: string, origen: 'humano' | 'ia' = 'humano',
): Promise<void> {
  const db = clienteServidor();
  const { error } = await db.from('mensajes').insert({
    conversacion_id: conversacionId, remitente: 'agente', texto, origen, estado: 'enviado',
  });
  asegurarOk(error, 'Registrar mensaje del agente');
}

export async function crearConversacionNueva(datos: {
  contactoId: string; canal: string; prioridad?: 'baja' | 'media' | 'alta'; etiquetas?: string[];
}): Promise<Conversation> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  const { data, error } = await db.from('conversaciones').insert({
    workspace_id: ws, contacto_id: datos.contactoId, canal: datos.canal, estado: 'abierta',
    prioridad: datos.prioridad ?? 'media', etiquetas: datos.etiquetas ?? [], modo_control: 'copiloto',
  }).select('*').single();
  asegurarOk(error, 'Crear conversación');
  const fila = data as ConversacionRow;
  const conversacion: Conversation = aConversacion(fila, []);
  void despacharEventoN8n('conversacion.creada', { conversacion });
  return conversacion;
}

// ---------- Oportunidades ----------
export async function listarOportunidades(etapa?: string, limite = 50): Promise<Opportunity[]> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  let q = db.from('oportunidades').select('*').eq('workspace_id', ws).order('fecha_creacion', { ascending: false }).limit(limite);
  if (etapa) q = q.eq('etapa', etapa);
  const { data, error } = await q;
  asegurarOk(error, 'Listar oportunidades');
  return ((data ?? []) as OportunidadRow[]).map(aOportunidad);
}

export async function crearOportunidad(datos: {
  nombre: string; contactoId: string; valorEstimado: number;
  etapa: OpportunityStage; notas?: string; probabilidad?: number; moneda?: string;
  fechaCierre?: string; responsable?: string; producto?: string; motivoPerdida?: string;
}): Promise<Opportunity> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  const { data, error } = await db.from('oportunidades').insert({
    workspace_id: ws,
    nombre: datos.nombre, contacto_id: datos.contactoId,
    valor_estimado: datos.valorEstimado, etapa: datos.etapa, notas: datos.notas ?? '',
    probabilidad: datos.probabilidad ?? 10, moneda: datos.moneda ?? 'MXN',
    fecha_cierre: datos.fechaCierre || null, responsable: datos.responsable ?? '',
    producto: datos.producto ?? '', motivo_perdida: datos.motivoPerdida ?? '',
  }).select('*').single();
  asegurarOk(error, 'Crear oportunidad');
  const oportunidad = aOportunidad(data as OportunidadRow);
  void despacharEventoN8n('oportunidad.creada', { oportunidad });
  return oportunidad;
}

export async function actualizarOportunidad(
  id: string,
  datos: Partial<{
    nombre: string; contactoId: string; valorEstimado: number; etapa: OpportunityStage; notas: string;
    probabilidad: number; moneda: string; fechaCierre: string; responsable: string;
    producto: string; motivoPerdida: string;
  }>,
): Promise<Opportunity | null> {
  const db = clienteServidor();
  const fila: Record<string, unknown> = {};
  if (datos.nombre !== undefined) fila.nombre = datos.nombre;
  if (datos.contactoId !== undefined) fila.contacto_id = datos.contactoId;
  if (datos.valorEstimado !== undefined) fila.valor_estimado = datos.valorEstimado;
  if (datos.etapa !== undefined) fila.etapa = datos.etapa;
  if (datos.notas !== undefined) fila.notas = datos.notas;
  if (datos.probabilidad !== undefined) fila.probabilidad = datos.probabilidad;
  if (datos.moneda !== undefined) fila.moneda = datos.moneda;
  if (datos.fechaCierre !== undefined) fila.fecha_cierre = datos.fechaCierre || null;
  if (datos.responsable !== undefined) fila.responsable = datos.responsable;
  if (datos.producto !== undefined) fila.producto = datos.producto;
  if (datos.motivoPerdida !== undefined) fila.motivo_perdida = datos.motivoPerdida;
  const { data, error } = await db.from('oportunidades').update(fila).eq('id', id).select('*').maybeSingle();
  asegurarOk(error, 'Actualizar oportunidad');
  if (!data) return null;
  const oportunidad = aOportunidad(data as OportunidadRow);
  void despacharEventoN8n('oportunidad.actualizada', { oportunidad });
  return oportunidad;
}

// ---------- Tareas ----------
export interface TareaServer {
  id: string;
  titulo: string;
  descripcion: string;
  contactoId: string | null;
  oportunidadId: string | null;
  conversacionId: string | null;
  estado: string;
  prioridad: string;
  asignadoNombre: string;
  fechaVencimiento: string | null;
  fechaCreacion: string;
  fechaCompletada: string | null;
}

interface TareaRow {
  id: string; titulo: string; descripcion: string;
  contacto_id: string | null; oportunidad_id: string | null; conversacion_id: string | null;
  estado: string; prioridad: string; asignado_nombre: string;
  fecha_vencimiento: string | null; fecha_creacion: string; fecha_completada: string | null;
}

const aTarea = (r: TareaRow): TareaServer => ({
  id: r.id, titulo: r.titulo, descripcion: r.descripcion,
  contactoId: r.contacto_id, oportunidadId: r.oportunidad_id, conversacionId: r.conversacion_id,
  estado: r.estado, prioridad: r.prioridad, asignadoNombre: r.asignado_nombre,
  fechaVencimiento: r.fecha_vencimiento, fechaCreacion: r.fecha_creacion,
  fechaCompletada: r.fecha_completada,
});

export async function listarTareas(estado?: string, limite = 100): Promise<TareaServer[]> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  let q = db.from('tasks').select('*').eq('workspace_id', ws)
    .order('fecha_vencimiento', { ascending: true, nullsFirst: false }).limit(limite);
  if (estado) q = q.eq('estado', estado);
  const { data, error } = await q;
  asegurarOk(error, 'Listar tareas');
  return ((data ?? []) as TareaRow[]).map(aTarea);
}

export async function crearTarea(datos: {
  titulo: string; descripcion?: string; contactoId?: string | null;
  oportunidadId?: string | null; conversacionId?: string | null;
  prioridad?: string; asignadoNombre?: string; fechaVencimiento?: string | null;
}): Promise<TareaServer> {
  const db = clienteServidor();
  const ws = await workspacePorDefecto();
  const { data, error } = await db.from('tasks').insert({
    workspace_id: ws,
    titulo: datos.titulo,
    descripcion: datos.descripcion ?? '',
    contacto_id: datos.contactoId || null,
    oportunidad_id: datos.oportunidadId || null,
    conversacion_id: datos.conversacionId || null,
    estado: 'pendiente',
    prioridad: datos.prioridad ?? 'media',
    asignado_nombre: datos.asignadoNombre ?? '',
    fecha_vencimiento: datos.fechaVencimiento || null,
  }).select('*').single();
  asegurarOk(error, 'Crear tarea');
  return aTarea(data as TareaRow);
}

export async function actualizarTarea(
  id: string,
  datos: Partial<{
    titulo: string; descripcion: string; estado: string; prioridad: string;
    asignadoNombre: string; fechaVencimiento: string | null;
  }>,
): Promise<TareaServer | null> {
  const db = clienteServidor();
  const fila: Record<string, unknown> = {};
  if (datos.titulo !== undefined) fila.titulo = datos.titulo;
  if (datos.descripcion !== undefined) fila.descripcion = datos.descripcion;
  if (datos.estado !== undefined) {
    fila.estado = datos.estado;
    fila.fecha_completada = datos.estado === 'completada' ? new Date().toISOString() : null;
  }
  if (datos.prioridad !== undefined) fila.prioridad = datos.prioridad;
  if (datos.asignadoNombre !== undefined) fila.asignado_nombre = datos.asignadoNombre;
  if (datos.fechaVencimiento !== undefined) fila.fecha_vencimiento = datos.fechaVencimiento || null;
  const { data, error } = await db.from('tasks').update(fila).eq('id', id).select('*').maybeSingle();
  asegurarOk(error, 'Actualizar tarea');
  return data ? aTarea(data as TareaRow) : null;
}
