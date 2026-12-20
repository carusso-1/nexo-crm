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
  empresa: string; canal_origen: string; etiquetas: string[] | null;
  notas: string; fecha_registro: string;
}
interface ConversacionRow {
  id: string; contacto_id: string; canal: string; estado: string;
  prioridad: string; etiquetas: string[] | null; fecha_ultimo_mensaje: string;
}
interface OportunidadRow {
  id: string; nombre: string; contacto_id: string;
  valor_estimado: number | string; etapa: string; notas: string; fecha_creacion: string;
}

const aContacto = (r: ContactoRow): Contact => ({
  id: r.id, nombreCompleto: r.nombre_completo, correo: r.correo,
  telefono: r.telefono ?? undefined, empresa: r.empresa,
  canalOrigen: r.canal_origen as Contact['canalOrigen'],
  etiquetas: r.etiquetas ?? [], notas: r.notas, fechaRegistro: r.fecha_registro,
});

const aOportunidad = (r: OportunidadRow): Opportunity => ({
  id: r.id, nombre: r.nombre, contactoId: r.contacto_id,
  valorEstimado: Number(r.valor_estimado), etapa: r.etapa as OpportunityStage,
  notas: r.notas, fechaCreacion: r.fecha_creacion,
});

export function asegurarOk(error: { message: string; code?: string } | null, contexto: string): void {
  if (error) {
    const e = new Error(`${contexto}: ${error.message}`) as Error & { code?: string };
    e.code = error.code;
    throw e;
  }
}

export async function resumenMetricas(): Promise<Metricas> {
  const db = clienteServidor();
  const [contactos, abiertas, pendientes, resueltas, oportunidades] = await Promise.all([
    db.from('contactos').select('id', { count: 'exact', head: true }),
    db.from('conversaciones').select('id', { count: 'exact', head: true }).eq('estado', 'abierta'),
    db.from('conversaciones').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
    db.from('conversaciones').select('id', { count: 'exact', head: true }).eq('estado', 'resuelta'),
    db.from('oportunidades').select('etapa, valor_estimado'),
  ]);
  asegurarOk(contactos.error, 'Contar contactos');
  asegurarOk(oportunidades.error, 'Leer oportunidades');

  const etapas: OpportunityStage[] = ['nuevo', 'contactado', 'negociacion', 'ganado', 'perdido'];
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
  let q = db.from('contactos').select('*').order('fecha_registro', { ascending: false }).limit(limite);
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
  canalOrigen: Contact['canalOrigen']; etiquetas?: string[]; notas?: string;
}): Promise<Contact> {
  const db = clienteServidor();
  const { data, error } = await db.from('contactos').insert({
    nombre_completo: datos.nombreCompleto,
    correo: datos.correo,
    telefono: datos.telefono?.trim() ? datos.telefono.trim() : null,
    empresa: datos.empresa,
    canal_origen: datos.canalOrigen,
    etiquetas: datos.etiquetas ?? [],
    notas: datos.notas ?? '',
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
    empresa: string; canalOrigen: string; etiquetas: string[]; notas: string;
  }>,
): Promise<Contact | null> {
  const db = clienteServidor();
  const fila: Record<string, unknown> = {};
  if (datos.nombreCompleto !== undefined) fila.nombre_completo = datos.nombreCompleto;
  if (datos.correo !== undefined) fila.correo = datos.correo;
  if (datos.telefono !== undefined) fila.telefono = datos.telefono;
  if (datos.empresa !== undefined) fila.empresa = datos.empresa;
  if (datos.canalOrigen !== undefined) fila.canal_origen = datos.canalOrigen;
  if (datos.etiquetas !== undefined) fila.etiquetas = datos.etiquetas;
  if (datos.notas !== undefined) fila.notas = datos.notas;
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
  const { error } = await db.from('identidades_externas').upsert(
    { proveedor, id_externo: idExterno, contacto_id: contactoId, metadata },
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
  return {
    id: fila.id, contactoId: fila.contacto_id, canal: fila.canal as Conversation['canal'],
    estado: fila.estado as Conversation['estado'], prioridad: fila.prioridad as Conversation['prioridad'],
    etiquetas: fila.etiquetas ?? [], fechaUltimoMensaje: fila.fecha_ultimo_mensaje,
    mensajes: ((mensajes ?? []) as { id: string; remitente: string; texto: string; fecha_hora: string }[])
      .map((m) => ({ id: m.id, remitente: m.remitente as 'contacto' | 'agente', texto: m.texto, fechaHora: m.fecha_hora })),
  };
}

export async function obtenerOCrearConversacion(
  contactoId: string,
  canal: Proveedor | string,
  prioridad: 'baja' | 'media' | 'alta' = 'media',
): Promise<Conversation> {
  const activa = await obtenerConversacionActiva(contactoId, canal);
  if (activa) return activa;
  const db = clienteServidor();
  const { data, error } = await db.from('conversaciones').insert({
    contacto_id: contactoId, canal, estado: 'abierta', prioridad, etiquetas: [],
  }).select('*').single();
  asegurarOk(error, 'Crear conversación');
  const fila = data as ConversacionRow;
  const conversacion: Conversation = {
    id: fila.id, contactoId, canal: fila.canal as Conversation['canal'],
    estado: fila.estado as Conversation['estado'], prioridad: fila.prioridad as Conversation['prioridad'],
    etiquetas: fila.etiquetas ?? [], fechaUltimoMensaje: fila.fecha_ultimo_mensaje, mensajes: [],
  };
  void despacharEventoN8n('conversacion.creada', { conversacion });
  return conversacion;
}

export async function registrarMensajeEntrante(
  conversacionId: string,
  texto: string,
  idExternoMensaje?: string,
): Promise<void> {
  const db = clienteServidor();
  const { error } = await db.from('mensajes').insert({
    conversacion_id: conversacionId, remitente: 'contacto', texto,
  });
  asegurarOk(error, 'Registrar mensaje entrante');
  void despacharEventoN8n('mensaje.recibido', {
    conversacionId, texto, idExternoMensaje: idExternoMensaje ?? null,
  });
}

export async function listarConversaciones(filtros: {
  estado?: string; canal?: string; limite?: number;
}): Promise<Conversation[]> {
  const db = clienteServidor();
  let q = db.from('conversaciones').select('*')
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
    salida.push({
      id: fila.id, contactoId: fila.contacto_id, canal: fila.canal as Conversation['canal'],
      estado: fila.estado as Conversation['estado'], prioridad: fila.prioridad as Conversation['prioridad'],
      etiquetas: fila.etiquetas ?? [], fechaUltimoMensaje: fila.fecha_ultimo_mensaje,
      mensajes: ((mensajes ?? []) as { id: string; remitente: string; texto: string; fecha_hora: string }[])
        .map((m) => ({ id: m.id, remitente: m.remitente as 'contacto' | 'agente', texto: m.texto, fechaHora: m.fecha_hora })),
    });
  }
  return salida;
}

export async function obtenerConversacion(id: string): Promise<Conversation | null> {
  const lista = await listarConversaciones({ limite: 500 });
  return lista.find((c) => c.id === id) ?? null;
}

export async function actualizarConversacion(
  id: string,
  cambios: { estado?: string; prioridad?: string },
): Promise<Conversation | null> {
  const db = clienteServidor();
  const fila: Record<string, string> = {};
  if (cambios.estado) fila.estado = cambios.estado;
  if (cambios.prioridad) fila.prioridad = cambios.prioridad;
  if (Object.keys(fila).length > 0) {
    const { error } = await db.from('conversaciones').update(fila).eq('id', id);
    asegurarOk(error, 'Actualizar conversación');
  }
  const actualizada = await obtenerConversacion(id);
  if (actualizada) void despacharEventoN8n('conversacion.actualizada', { conversacion: actualizada });
  return actualizada;
}

export async function registrarMensajeAgente(conversacionId: string, texto: string): Promise<void> {
  const db = clienteServidor();
  const { error } = await db.from('mensajes').insert({
    conversacion_id: conversacionId, remitente: 'agente', texto,
  });
  asegurarOk(error, 'Registrar mensaje del agente');
}

export async function crearConversacionNueva(datos: {
  contactoId: string; canal: string; prioridad?: 'baja' | 'media' | 'alta'; etiquetas?: string[];
}): Promise<Conversation> {
  const db = clienteServidor();
  const { data, error } = await db.from('conversaciones').insert({
    contacto_id: datos.contactoId, canal: datos.canal, estado: 'abierta',
    prioridad: datos.prioridad ?? 'media', etiquetas: datos.etiquetas ?? [],
  }).select('*').single();
  asegurarOk(error, 'Crear conversación');
  const fila = data as ConversacionRow;
  const conversacion: Conversation = {
    id: fila.id, contactoId: fila.contacto_id, canal: fila.canal as Conversation['canal'],
    estado: fila.estado as Conversation['estado'], prioridad: fila.prioridad as Conversation['prioridad'],
    etiquetas: fila.etiquetas ?? [], fechaUltimoMensaje: fila.fecha_ultimo_mensaje, mensajes: [],
  };
  void despacharEventoN8n('conversacion.creada', { conversacion });
  return conversacion;
}

// ---------- Oportunidades ----------
export async function listarOportunidades(etapa?: string, limite = 50): Promise<Opportunity[]> {
  const db = clienteServidor();
  let q = db.from('oportunidades').select('*').order('fecha_creacion', { ascending: false }).limit(limite);
  if (etapa) q = q.eq('etapa', etapa);
  const { data, error } = await q;
  asegurarOk(error, 'Listar oportunidades');
  return ((data ?? []) as OportunidadRow[]).map(aOportunidad);
}

export async function crearOportunidad(datos: {
  nombre: string; contactoId: string; valorEstimado: number;
  etapa: OpportunityStage; notas?: string;
}): Promise<Opportunity> {
  const db = clienteServidor();
  const { data, error } = await db.from('oportunidades').insert({
    nombre: datos.nombre, contacto_id: datos.contactoId,
    valor_estimado: datos.valorEstimado, etapa: datos.etapa, notas: datos.notas ?? '',
  }).select('*').single();
  asegurarOk(error, 'Crear oportunidad');
  const oportunidad = aOportunidad(data as OportunidadRow);
  void despacharEventoN8n('oportunidad.creada', { oportunidad });
  return oportunidad;
}

export async function actualizarOportunidad(
  id: string,
  datos: Partial<{ nombre: string; contactoId: string; valorEstimado: number; etapa: OpportunityStage; notas: string }>,
): Promise<Opportunity | null> {
  const db = clienteServidor();
  const fila: Record<string, unknown> = {};
  if (datos.nombre !== undefined) fila.nombre = datos.nombre;
  if (datos.contactoId !== undefined) fila.contacto_id = datos.contactoId;
  if (datos.valorEstimado !== undefined) fila.valor_estimado = datos.valorEstimado;
  if (datos.etapa !== undefined) fila.etapa = datos.etapa;
  if (datos.notas !== undefined) fila.notas = datos.notas;
  const { data, error } = await db.from('oportunidades').update(fila).eq('id', id).select('*').maybeSingle();
  asegurarOk(error, 'Actualizar oportunidad');
  if (!data) return null;
  const oportunidad = aOportunidad(data as OportunidadRow);
  void despacharEventoN8n('oportunidad.actualizada', { oportunidad });
  return oportunidad;
}
