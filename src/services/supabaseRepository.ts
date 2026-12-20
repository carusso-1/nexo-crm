import { crearDatosDemo } from '../data/seed';
import type {
  Contact,
  Conversation,
  CRMDatabase,
  Message,
  Opportunity,
  OpportunityStage,
} from '../types/models';
import { nuevoId } from '../utils/helpers';
import { supabase } from './supabaseClient';
import type { NuevoContacto, NuevaOportunidad } from '../hooks/useCRMStore';

/**
 * Repositorio remoto: traduce entre las filas de Postgres (snake_case)
 * y los modelos de la app (camelCase). Es el ÚNICO código (junto a
 * storage.ts en modo local) que sabe hablar con la base de datos;
 * los módulos de la interfaz no cambian.
 */

interface ContactoRow {
  id: string;
  nombre_completo: string;
  correo: string;
  telefono: string | null;
  empresa: string;
  canal_origen: string;
  etiquetas: string[] | null;
  notas: string;
  fecha_registro: string;
}

interface ConversacionRow {
  id: string;
  contacto_id: string;
  canal: string;
  estado: string;
  prioridad: string;
  etiquetas: string[] | null;
  fecha_ultimo_mensaje: string;
}

interface MensajeRow {
  id: string;
  conversacion_id: string;
  remitente: string;
  texto: string;
  fecha_hora: string;
}

interface OportunidadRow {
  id: string;
  nombre: string;
  contacto_id: string;
  valor_estimado: number | string;
  etapa: string;
  notas: string;
  fecha_creacion: string;
}

function asegurarCliente() {
  if (!supabase) throw new Error('Supabase no está configurado (faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).');
  return supabase;
}

function asegurarOk(error: { message: string } | null, contexto: string) {
  if (error) throw new Error(`${contexto}: ${error.message}`);
}

// ---------- Mapeos fila -> modelo ----------
const aContacto = (r: ContactoRow): Contact => ({
  id: r.id,
  nombreCompleto: r.nombre_completo,
  correo: r.correo,
  telefono: r.telefono ?? undefined,
  empresa: r.empresa,
  canalOrigen: r.canal_origen as Contact['canalOrigen'],
  etiquetas: r.etiquetas ?? [],
  notas: r.notas,
  fechaRegistro: r.fecha_registro,
});

const aMensaje = (r: MensajeRow): Message => ({
  id: r.id,
  remitente: r.remitente as Message['remitente'],
  texto: r.texto,
  fechaHora: r.fecha_hora,
});

const aOportunidad = (r: OportunidadRow): Opportunity => ({
  id: r.id,
  nombre: r.nombre,
  contactoId: r.contacto_id,
  valorEstimado: Number(r.valor_estimado),
  etapa: r.etapa as OpportunityStage,
  notas: r.notas,
  fechaCreacion: r.fecha_creacion,
});

// ---------- Mapeos modelo -> fila ----------
const contactoAFila = (c: Contact) => ({
  id: c.id,
  nombre_completo: c.nombreCompleto,
  correo: c.correo,
  telefono: c.telefono ?? null,
  empresa: c.empresa,
  canal_origen: c.canalOrigen,
  etiquetas: c.etiquetas,
  notas: c.notas,
  fecha_registro: c.fechaRegistro,
});

const datosContactoAFila = (d: NuevoContacto) => ({
  nombre_completo: d.nombreCompleto,
  correo: d.correo,
  telefono: d.telefono?.trim() ? d.telefono.trim() : null,
  empresa: d.empresa,
  canal_origen: d.canalOrigen,
  etiquetas: d.etiquetas,
  notas: d.notas,
});

const conversacionAFila = (cv: Conversation) => ({
  id: cv.id,
  contacto_id: cv.contactoId,
  canal: cv.canal,
  estado: cv.estado,
  prioridad: cv.prioridad,
  etiquetas: cv.etiquetas,
  fecha_ultimo_mensaje: cv.fechaUltimoMensaje,
});

const mensajeAFila = (conversacionId: string, m: Message) => ({
  id: m.id,
  conversacion_id: conversacionId,
  remitente: m.remitente,
  texto: m.texto,
  fecha_hora: m.fechaHora,
});

const oportunidadAFila = (o: Opportunity) => ({
  id: o.id,
  nombre: o.nombre,
  contacto_id: o.contactoId,
  valor_estimado: o.valorEstimado,
  etapa: o.etapa,
  notas: o.notas,
  fecha_creacion: o.fechaCreacion,
});

const datosOportunidadAFila = (d: NuevaOportunidad) => ({
  nombre: d.nombre,
  contacto_id: d.contactoId,
  valor_estimado: d.valorEstimado,
  etapa: d.etapa,
  notas: d.notas,
});

// ---------- Lectura completa (para cargar la app) ----------
export async function obtenerBaseRemota(): Promise<CRMDatabase> {
  const db = asegurarCliente();
  const [contactos, conversaciones, mensajes, oportunidades] = await Promise.all([
    db.from('contactos').select('*').order('fecha_registro', { ascending: false }),
    db.from('conversaciones').select('*').order('fecha_ultimo_mensaje', { ascending: false }),
    db.from('mensajes').select('*').order('fecha_hora', { ascending: true }),
    db.from('oportunidades').select('*').order('fecha_creacion', { ascending: false }),
  ]);
  asegurarOk(contactos.error, 'Leer contactos');
  asegurarOk(conversaciones.error, 'Leer conversaciones');
  asegurarOk(mensajes.error, 'Leer mensajes');
  asegurarOk(oportunidades.error, 'Leer oportunidades');

  const mensajesPorConversacion = new Map<string, Message[]>();
  for (const fila of (mensajes.data ?? []) as MensajeRow[]) {
    const lista = mensajesPorConversacion.get(fila.conversacion_id) ?? [];
    lista.push(aMensaje(fila));
    mensajesPorConversacion.set(fila.conversacion_id, lista);
  }

  return {
    version: 1,
    contactos: ((contactos.data ?? []) as ContactoRow[]).map(aContacto),
    conversaciones: ((conversaciones.data ?? []) as ConversacionRow[]).map((r) => ({
      id: r.id,
      contactoId: r.contacto_id,
      canal: r.canal as Conversation['canal'],
      estado: r.estado as Conversation['estado'],
      prioridad: r.prioridad as Conversation['prioridad'],
      etiquetas: r.etiquetas ?? [],
      fechaUltimoMensaje: r.fecha_ultimo_mensaje,
      mensajes: mensajesPorConversacion.get(r.id) ?? [],
    })),
    oportunidades: ((oportunidades.data ?? []) as OportunidadRow[]).map(aOportunidad),
  };
}

/**
 * Si la base remota está vacía (primera conexión), siembra los datos demo
 * con UUID nuevos y devuelve la base ya mapeada. Si ya tiene datos, no toca nada.
 */
export async function sembrarSiVacio(): Promise<CRMDatabase> {
  const db = asegurarCliente();
  const { count, error } = await db
    .from('contactos')
    .select('id', { count: 'exact', head: true });
  asegurarOk(error, 'Contar contactos');
  if ((count ?? 0) > 0) return obtenerBaseRemota();

  const demo = crearDatosDemo();
  const mapa = new Map<string, string>();
  const mapearId = (id: string) => {
    if (!mapa.has(id)) mapa.set(id, nuevoId());
    return mapa.get(id) as string;
  };

  const contactos: Contact[] = demo.contactos.map((c) => ({ ...c, id: mapearId(c.id) }));
  const conversaciones: Conversation[] = demo.conversaciones.map((cv) => ({
    ...cv,
    id: mapearId(cv.id),
    contactoId: mapearId(cv.contactoId),
    mensajes: cv.mensajes.map((m) => ({ ...m, id: mapearId(m.id) })),
  }));
  const oportunidades: Opportunity[] = demo.oportunidades.map((o) => ({
    ...o,
    id: mapearId(o.id),
    contactoId: mapearId(o.contactoId),
  }));

  asegurarOk((await db.from('contactos').insert(contactos.map(contactoAFila))).error, 'Sembrar contactos');
  asegurarOk(
    (await db.from('conversaciones').insert(conversaciones.map(conversacionAFila))).error,
    'Sembrar conversaciones',
  );
  const mensajes = conversaciones.flatMap((cv) =>
    cv.mensajes.map((m) => mensajeAFila(cv.id, m)),
  );
  if (mensajes.length > 0) {
    asegurarOk((await db.from('mensajes').insert(mensajes)).error, 'Sembrar mensajes');
  }
  asegurarOk(
    (await db.from('oportunidades').insert(oportunidades.map(oportunidadAFila))).error,
    'Sembrar oportunidades',
  );

  return { version: 1, contactos, conversaciones, oportunidades };
}

// ---------- Escrituras (una por acción de la interfaz) ----------
export async function insertarContactoRemoto(contacto: Contact): Promise<void> {
  const db = asegurarCliente();
  asegurarOk((await db.from('contactos').insert(contactoAFila(contacto))).error, 'Guardar contacto');
}

export async function actualizarContactoRemoto(id: string, datos: NuevoContacto): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('contactos').update(datosContactoAFila(datos)).eq('id', id)).error,
    'Actualizar contacto',
  );
}

export async function insertarConversacionRemota(conversacion: Conversation): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('conversaciones').insert(conversacionAFila(conversacion))).error,
    'Guardar conversación',
  );
  if (conversacion.mensajes.length > 0) {
    asegurarOk(
      (await db.from('mensajes').insert(conversacion.mensajes.map((m) => mensajeAFila(conversacion.id, m)))).error,
      'Guardar mensaje inicial',
    );
  }
}

export async function insertarMensajeRemoto(conversacionId: string, mensaje: Message): Promise<void> {
  const db = asegurarCliente();
  // Un trigger en la base actualiza solo fecha_ultimo_mensaje de la conversación.
  asegurarOk(
    (await db.from('mensajes').insert(mensajeAFila(conversacionId, mensaje))).error,
    'Guardar respuesta',
  );
}

export async function actualizarConversacionRemota(
  id: string,
  cambios: Partial<Pick<Conversation, 'estado' | 'prioridad'>>,
): Promise<void> {
  const db = asegurarCliente();
  const fila: Record<string, string> = {};
  if (cambios.estado) fila.estado = cambios.estado;
  if (cambios.prioridad) fila.prioridad = cambios.prioridad;
  if (Object.keys(fila).length === 0) return;
  asegurarOk((await db.from('conversaciones').update(fila).eq('id', id)).error, 'Actualizar conversación');
}

export async function insertarOportunidadRemota(oportunidad: Opportunity): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('oportunidades').insert(oportunidadAFila(oportunidad))).error,
    'Guardar oportunidad',
  );
}

export async function actualizarOportunidadRemota(id: string, datos: NuevaOportunidad): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('oportunidades').update(datosOportunidadAFila(datos)).eq('id', id)).error,
    'Actualizar oportunidad',
  );
}

export async function cambiarEtapaRemota(id: string, etapa: OpportunityStage): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('oportunidades').update({ etapa }).eq('id', id)).error,
    'Cambiar etapa',
  );
}
