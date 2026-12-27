import { supabase } from './supabaseClient';

/**
 * Operaciones 2.0 vía Supabase (REST del cliente) + endpoints del servidor.
 * Solo se usa en modo 'supabase'; en modo local la UI muestra el estado vacío
 * honesto o trabaja con memoria según el módulo lo indique.
 */

export interface Empresa {
  id: string;
  nombre: string;
  industria: string;
  sitioWeb: string;
  telefono: string;
  correo: string;
  direccion: string;
  notas: string;
  fechaCreacion: string;
}

export interface Tarea {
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
}

export interface Agente {
  id: string;
  nombre: string;
  descripcion: string;
  objetivo: string;
  instrucciones: string;
  proveedor: string;
  modelo: string;
  herramientas: string[];
  canales: string[];
  baseConocimientoId: string | null;
  limitePasos: number;
  presupuestoMensual: number | null;
  reglasEscalamiento: string;
  estado: string;
  version: number;
}

export interface DocumentoKb {
  id: string;
  baseId: string;
  titulo: string;
  tipo: string;
  contenido: string;
  fuente: string;
  fechaCreacion: string;
}

export interface BaseKb {
  id: string;
  nombre: string;
  descripcion: string;
  activa: boolean;
}

export interface Workflow {
  id: string;
  nombre: string;
  descripcion: string;
  disparador: string;
  estado: string;
  ultimaEjecucion: string | null;
  ultimoError: string;
}

export interface EjecucionAgente {
  id: string;
  proveedor: string;
  modelo: string;
  evento: string;
  estado: string;
  tokensEntrada: number | null;
  tokensSalida: number | null;
  costoReportado: number | null;
  duracionMs: number | null;
  fecha: string;
}

function asegurarDb() {
  if (!supabase) throw new Error('Supabase no configurado en esta copia.');
  return supabase;
}

const ok = (error: { message: string } | null, ctx: string) => {
  if (error) throw new Error(`${ctx}: ${error.message}`);
};

// ---------- Empresas ----------
export async function listarEmpresas(ws: string): Promise<Empresa[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('companies').select('*')
    .eq('workspace_id', ws).order('nombre', { ascending: true });
  ok(error, 'Leer empresas');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, nombre: r.nombre, industria: r.industria ?? '', sitioWeb: r.sitio_web ?? '',
    telefono: r.telefono ?? '', correo: r.correo ?? '', direccion: r.direccion ?? '',
    notas: r.notas ?? '', fechaCreacion: r.fecha_creacion,
  }));
}

export async function crearEmpresa(ws: string, datos: Omit<Empresa, 'id' | 'fechaCreacion'>): Promise<void> {
  const db = asegurarDb();
  const { error } = await db.from('companies').insert({
    workspace_id: ws, nombre: datos.nombre, industria: datos.industria,
    sitio_web: datos.sitioWeb, telefono: datos.telefono, correo: datos.correo,
    direccion: datos.direccion, notas: datos.notas,
  });
  ok(error, 'Crear empresa');
}

export async function actualizarEmpresa(id: string, datos: Partial<Omit<Empresa, 'id' | 'fechaCreacion'>>): Promise<void> {
  const db = asegurarDb();
  const fila: Record<string, unknown> = {};
  if (datos.nombre !== undefined) fila.nombre = datos.nombre;
  if (datos.industria !== undefined) fila.industria = datos.industria;
  if (datos.sitioWeb !== undefined) fila.sitio_web = datos.sitioWeb;
  if (datos.telefono !== undefined) fila.telefono = datos.telefono;
  if (datos.correo !== undefined) fila.correo = datos.correo;
  if (datos.direccion !== undefined) fila.direccion = datos.direccion;
  if (datos.notas !== undefined) fila.notas = datos.notas;
  fila.fecha_actualizacion = new Date().toISOString();
  const { error } = await db.from('companies').update(fila).eq('id', id);
  ok(error, 'Actualizar empresa');
}

// ---------- Tareas ----------
export async function listarTareas(ws: string): Promise<Tarea[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('tasks').select('*')
    .eq('workspace_id', ws)
    .order('fecha_vencimiento', { ascending: true, nullsFirst: false });
  ok(error, 'Leer tareas');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, titulo: r.titulo, descripcion: r.descripcion ?? '',
    contactoId: r.contacto_id, oportunidadId: r.oportunidad_id, conversacionId: r.conversacion_id,
    estado: r.estado, prioridad: r.prioridad, asignadoNombre: r.asignado_nombre ?? '',
    fechaVencimiento: r.fecha_vencimiento, fechaCreacion: r.fecha_creacion,
  }));
}

export async function crearTarea(ws: string, datos: {
  titulo: string; descripcion?: string; contactoId?: string | null;
  oportunidadId?: string | null; conversacionId?: string | null;
  prioridad?: string; asignadoNombre?: string; fechaVencimiento?: string | null;
}): Promise<void> {
  const db = asegurarDb();
  const { error } = await db.from('tasks').insert({
    workspace_id: ws, titulo: datos.titulo, descripcion: datos.descripcion ?? '',
    contacto_id: datos.contactoId || null, oportunidad_id: datos.oportunidadId || null,
    conversacion_id: datos.conversacionId || null, estado: 'pendiente',
    prioridad: datos.prioridad ?? 'media', asignado_nombre: datos.asignadoNombre ?? '',
    fecha_vencimiento: datos.fechaVencimiento || null,
  });
  ok(error, 'Crear tarea');
}

export async function actualizarTarea(id: string, datos: Partial<Tarea>): Promise<void> {
  const db = asegurarDb();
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
  const { error } = await db.from('tasks').update(fila).eq('id', id);
  ok(error, 'Actualizar tarea');
}

// ---------- Agentes ----------
export async function listarAgentes(ws: string): Promise<Agente[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('agents').select('*')
    .eq('workspace_id', ws).order('fecha_creacion', { ascending: true });
  ok(error, 'Leer agentes');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, nombre: r.nombre, descripcion: r.descripcion ?? '', objetivo: r.objetivo ?? '',
    instrucciones: r.instrucciones ?? '', proveedor: r.proveedor, modelo: r.modelo ?? '',
    herramientas: r.herramientas ?? [], canales: r.canales ?? [],
    baseConocimientoId: r.base_conocimiento_id, limitePasos: r.limite_pasos,
    presupuestoMensual: r.presupuesto_mensual !== null ? Number(r.presupuesto_mensual) : null,
    reglasEscalamiento: r.reglas_escalamiento ?? '', estado: r.estado, version: r.version,
  }));
}

export async function guardarAgente(ws: string, agente: Omit<Agente, 'id' | 'version'> & { id?: string; version?: number }): Promise<void> {
  const db = asegurarDb();
  const fila = {
    workspace_id: ws, nombre: agente.nombre, descripcion: agente.descripcion,
    objetivo: agente.objetivo, instrucciones: agente.instrucciones,
    proveedor: agente.proveedor, modelo: agente.modelo,
    herramientas: agente.herramientas, canales: agente.canales,
    base_conocimiento_id: agente.baseConocimientoId, limite_pasos: agente.limitePasos,
    presupuesto_mensual: agente.presupuestoMensual, reglas_escalamiento: agente.reglasEscalamiento,
    estado: agente.estado, fecha_actualizacion: new Date().toISOString(),
  };
  if (agente.id) {
    const { error } = await db.from('agents')
      .update({ ...fila, version: (agente.version ?? 1) + 1 }).eq('id', agente.id);
    ok(error, 'Actualizar agente');
  } else {
    const { error } = await db.from('agents').insert(fila);
    ok(error, 'Crear agente');
  }
}

export async function listarEjecuciones(ws: string, limite = 30): Promise<EjecucionAgente[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('agent_runs').select('*')
    .eq('workspace_id', ws).order('fecha', { ascending: false }).limit(limite);
  if (error) return [];
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, proveedor: r.proveedor, modelo: r.modelo, evento: r.evento,
    estado: r.estado, tokensEntrada: r.tokens_entrada, tokensSalida: r.tokens_salida,
    costoReportado: r.costo_reportado !== null ? Number(r.costo_reportado) : null,
    duracionMs: r.duracion_ms, fecha: r.fecha,
  }));
}

// ---------- Knowledge Hub ----------
export async function listarBasesKb(ws: string): Promise<BaseKb[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('knowledge_bases').select('*')
    .eq('workspace_id', ws).order('nombre', { ascending: true });
  ok(error, 'Leer bases de conocimiento');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, nombre: r.nombre, descripcion: r.descripcion ?? '', activa: r.activa,
  }));
}

export async function listarDocumentosKb(ws: string): Promise<DocumentoKb[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('knowledge_documents').select('*')
    .eq('workspace_id', ws).order('fecha_creacion', { ascending: false });
  ok(error, 'Leer documentos KB');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, baseId: r.base_id, titulo: r.titulo, tipo: r.tipo,
    contenido: r.contenido ?? '', fuente: r.fuente ?? '', fechaCreacion: r.fecha_creacion,
  }));
}

export async function crearDocumentoKb(ws: string, baseId: string, datos: {
  titulo: string; tipo: string; contenido: string; fuente?: string;
}): Promise<void> {
  const db = asegurarDb();
  const { data, error } = await db.from('knowledge_documents').insert({
    workspace_id: ws, base_id: baseId, titulo: datos.titulo, tipo: datos.tipo,
    contenido: datos.contenido, fuente: datos.fuente ?? '',
  }).select('id').single();
  ok(error, 'Crear documento KB');
  const documentoId = (data as { id: string }).id;
  const trozos = datos.contenido.split(/\n\s*\n/).filter((t) => t.trim().length > 0);
  if (trozos.length > 0) {
    const { error: errorChunks } = await db.from('knowledge_chunks').insert(
      trozos.map((contenido, orden) => ({
        workspace_id: ws, base_id: baseId, documento_id: documentoId, orden, contenido,
      })),
    );
    ok(errorChunks, 'Crear fragmentos KB');
  }
}

// ---------- Automatizaciones ----------
export async function listarWorkflows(ws: string): Promise<Workflow[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('automation_workflows').select('*')
    .eq('workspace_id', ws).order('nombre', { ascending: true });
  ok(error, 'Leer automatizaciones');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, nombre: r.nombre, descripcion: r.descripcion ?? '', disparador: r.disparador ?? '',
    estado: r.estado, ultimaEjecucion: r.ultima_ejecucion, ultimoError: r.ultimo_error ?? '',
  }));
}

export async function alternarWorkflow(id: string, activo: boolean): Promise<void> {
  const db = asegurarDb();
  const { error } = await db.from('automation_workflows')
    .update({ estado: activo ? 'activo' : 'inactivo' }).eq('id', id);
  ok(error, 'Cambiar estado de automatización');
}

// ---------- Equipo / configuración ----------
export interface Miembro {
  id: string;
  userId: string;
  rol: string;
}

export async function listarMiembros(ws: string): Promise<Miembro[]> {
  const db = asegurarDb();
  const { data, error } = await db.from('workspace_members').select('*')
    .eq('workspace_id', ws).order('fecha_creacion', { ascending: true });
  ok(error, 'Leer miembros');
  return ((data ?? []) as Record<string, any>[]).map((r) => ({
    id: r.id, userId: r.user_id, rol: r.rol,
  }));
}

export async function obtenerWorkspace(ws: string): Promise<{ nombre: string; empresa: string } | null> {
  const db = asegurarDb();
  const { data, error } = await db.from('workspaces').select('nombre, empresa').eq('id', ws).maybeSingle();
  if (error || !data) return null;
  return data as { nombre: string; empresa: string };
}

export async function actualizarWorkspace(ws: string, datos: { nombre: string; empresa: string }): Promise<void> {
  const db = asegurarDb();
  const { error } = await db.from('workspaces').update(datos).eq('id', ws);
  ok(error, 'Actualizar workspace');
}

/** JWT de la sesión actual (para endpoints protegidos del servidor). */
export async function tokenDeSesion(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
