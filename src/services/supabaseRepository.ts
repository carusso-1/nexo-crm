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
  empresa_id?: string | null;
  canal_origen: string;
  etiquetas: string[] | null;
  notas: string;
  responsable?: string | null;
  campos_personalizados?: Record<string, unknown> | null;
  fecha_registro: string;
}

interface ConversacionRow {
  id: string;
  contacto_id: string;
  canal: string;
  estado: string;
  prioridad: string;
  etiquetas: string[] | null;
  modo_control?: string | null;
  categoria?: string | null;
  resumen_ia?: string | null;
  agente_responsable?: string | null;
  fecha_ultimo_mensaje: string;
}

interface MensajeRow {
  id: string;
  conversacion_id: string;
  remitente: string;
  texto: string;
  fecha_hora: string;
  origen?: string | null;
  estado?: string | null;
  adjunto_nombre?: string | null;
}

interface OportunidadRow {
  id: string;
  nombre: string;
  contacto_id: string;
  valor_estimado: number | string;
  etapa: string;
  notas: string;
  probabilidad?: number | null;
  moneda?: string | null;
  fecha_cierre?: string | null;
  responsable?: string | null;
  producto?: string | null;
  motivo_perdida?: string | null;
  fecha_creacion: string;
}

function aCamposPersonalizados(valor: Record<string, unknown> | null | undefined): Record<string, string> {
  if (!valor || typeof valor !== 'object') return {};
  const salida: Record<string, string> = {};
  for (const [k, v] of Object.entries(valor)) {
    salida[k] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  return salida;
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
  empresaId: r.empresa_id ?? undefined,
  canalOrigen: r.canal_origen as Contact['canalOrigen'],
  etiquetas: r.etiquetas ?? [],
  notas: r.notas,
  responsable: r.responsable ?? '',
  camposPersonalizados: aCamposPersonalizados(r.campos_personalizados),
  fechaRegistro: r.fecha_registro,
});

const aMensaje = (r: MensajeRow): Message => ({
  id: r.id,
  remitente: r.remitente as Message['remitente'],
  texto: r.texto,
  fechaHora: r.fecha_hora,
  origen: (r.origen as Message['origen']) ?? 'humano',
  estado: (r.estado as Message['estado']) ?? 'enviado',
  adjuntoNombre: r.adjunto_nombre || undefined,
});

const aOportunidad = (r: OportunidadRow): Opportunity => ({
  id: r.id,
  nombre: r.nombre,
  contactoId: r.contacto_id,
  valorEstimado: Number(r.valor_estimado),
  etapa: r.etapa as OpportunityStage,
  notas: r.notas,
  probabilidad: r.probabilidad ?? undefined,
  moneda: r.moneda ?? 'MXN',
  fechaCierre: r.fecha_cierre ?? undefined,
  responsable: r.responsable ?? '',
  producto: r.producto ?? '',
  motivoPerdida: r.motivo_perdida ?? '',
  fechaCreacion: r.fecha_creacion,
});

// ---------- Mapeos modelo -> fila ----------
const contactoAFila = (c: Contact, workspaceId?: string) => ({
  id: c.id,
  ...(workspaceId ? { workspace_id: workspaceId } : {}),
  nombre_completo: c.nombreCompleto,
  correo: c.correo,
  telefono: c.telefono ?? null,
  empresa: c.empresa,
  empresa_id: c.empresaId ?? null,
  canal_origen: c.canalOrigen,
  etiquetas: c.etiquetas,
  notas: c.notas,
  responsable: c.responsable ?? '',
  campos_personalizados: c.camposPersonalizados ?? {},
  fecha_registro: c.fechaRegistro,
});

const datosContactoAFila = (d: NuevoContacto) => ({
  nombre_completo: d.nombreCompleto,
  correo: d.correo,
  telefono: d.telefono?.trim() ? d.telefono.trim() : null,
  empresa: d.empresa,
  empresa_id: d.empresaId ?? null,
  canal_origen: d.canalOrigen,
  etiquetas: d.etiquetas,
  notas: d.notas,
  responsable: d.responsable ?? '',
  campos_personalizados: d.camposPersonalizados ?? {},
});

const conversacionAFila = (cv: Conversation, workspaceId?: string) => ({
  id: cv.id,
  ...(workspaceId ? { workspace_id: workspaceId } : {}),
  contacto_id: cv.contactoId,
  canal: cv.canal,
  estado: cv.estado,
  prioridad: cv.prioridad,
  etiquetas: cv.etiquetas,
  modo_control: cv.modoControl ?? 'copiloto',
  categoria: cv.categoria ?? null,
  resumen_ia: cv.resumenIa ?? '',
  agente_responsable: cv.agenteResponsable ?? '',
  fecha_ultimo_mensaje: cv.fechaUltimoMensaje,
});

const mensajeAFila = (conversacionId: string, m: Message) => ({
  id: m.id,
  conversacion_id: conversacionId,
  remitente: m.remitente,
  texto: m.texto,
  fecha_hora: m.fechaHora,
  origen: m.origen ?? (m.remitente === 'agente' ? 'humano' : 'humano'),
  estado: m.estado ?? 'enviado',
  adjunto_nombre: m.adjuntoNombre ?? '',
});

const oportunidadAFila = (o: Opportunity, workspaceId?: string) => ({
  id: o.id,
  ...(workspaceId ? { workspace_id: workspaceId } : {}),
  nombre: o.nombre,
  contacto_id: o.contactoId,
  valor_estimado: o.valorEstimado,
  etapa: o.etapa,
  notas: o.notas,
  probabilidad: o.probabilidad ?? 10,
  moneda: o.moneda ?? 'MXN',
  fecha_cierre: o.fechaCierre || null,
  responsable: o.responsable ?? '',
  producto: o.producto ?? '',
  motivo_perdida: o.motivoPerdida ?? '',
  fecha_creacion: o.fechaCreacion,
});

const datosOportunidadAFila = (d: NuevaOportunidad) => ({
  nombre: d.nombre,
  contacto_id: d.contactoId,
  valor_estimado: d.valorEstimado,
  etapa: d.etapa,
  notas: d.notas,
  probabilidad: d.probabilidad ?? 10,
  moneda: d.moneda ?? 'MXN',
  fecha_cierre: d.fechaCierre || null,
  responsable: d.responsable ?? '',
  producto: d.producto ?? '',
  motivo_perdida: d.motivoPerdida ?? '',
});

// ---------- Lectura completa (para cargar la app) ----------
export async function obtenerBaseRemota(workspaceId?: string): Promise<CRMDatabase> {
  const db = asegurarCliente();
  let qContactos = db.from('contactos').select('*').order('fecha_registro', { ascending: false });
  let qConversaciones = db.from('conversaciones').select('*').order('fecha_ultimo_mensaje', { ascending: false });
  let qOportunidades = db.from('oportunidades').select('*').order('fecha_creacion', { ascending: false });
  if (workspaceId) {
    qContactos = qContactos.eq('workspace_id', workspaceId);
    qConversaciones = qConversaciones.eq('workspace_id', workspaceId);
    qOportunidades = qOportunidades.eq('workspace_id', workspaceId);
  }
  const [contactos, conversaciones, oportunidades] = await Promise.all([
    qContactos,
    qConversaciones,
    qOportunidades,
  ]);
  const idsConversaciones = ((conversaciones.data ?? []) as ConversacionRow[]).map((c) => c.id);
  const mensajes = idsConversaciones.length > 0
    ? await db.from('mensajes').select('*').in('conversacion_id', idsConversaciones).order('fecha_hora', { ascending: true })
    : { data: [], error: null };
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
      modoControl: (r.modo_control as Conversation['modoControl']) ?? 'copiloto',
      categoria: r.categoria ?? undefined,
      resumenIa: r.resumen_ia ?? '',
      agenteResponsable: r.agente_responsable ?? '',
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
export async function sembrarSiVacio(workspaceId?: string): Promise<CRMDatabase> {
  const db = asegurarCliente();
  let conteo = db.from('contactos').select('id', { count: 'exact', head: true });
  if (workspaceId) conteo = conteo.eq('workspace_id', workspaceId);
  const { count, error } = await conteo;
  asegurarOk(error, 'Contar contactos');
  if ((count ?? 0) > 0) return obtenerBaseRemota(workspaceId);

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

  asegurarOk((await db.from('contactos').insert(contactos.map((c) => contactoAFila(c, workspaceId)))).error, 'Sembrar contactos');
  asegurarOk(
    (await db.from('conversaciones').insert(conversaciones.map((cv) => conversacionAFila(cv, workspaceId)))).error,
    'Sembrar conversaciones',
  );
  const mensajes = conversaciones.flatMap((cv) =>
    cv.mensajes.map((m) => mensajeAFila(cv.id, m)),
  );
  if (mensajes.length > 0) {
    asegurarOk((await db.from('mensajes').insert(mensajes)).error, 'Sembrar mensajes');
  }
  asegurarOk(
    (await db.from('oportunidades').insert(oportunidades.map((o) => oportunidadAFila(o, workspaceId)))).error,
    'Sembrar oportunidades',
  );

  return { version: 1, contactos, conversaciones, oportunidades };
}

// ---------- Escrituras (una por acción de la interfaz) ----------
export async function insertarContactoRemoto(contacto: Contact, workspaceId?: string): Promise<void> {
  const db = asegurarCliente();
  asegurarOk((await db.from('contactos').insert(contactoAFila(contacto, workspaceId))).error, 'Guardar contacto');
}

export async function actualizarContactoRemoto(id: string, datos: NuevoContacto): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('contactos').update(datosContactoAFila(datos)).eq('id', id)).error,
    'Actualizar contacto',
  );
}

export async function insertarConversacionRemota(conversacion: Conversation, workspaceId?: string): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('conversaciones').insert(conversacionAFila(conversacion, workspaceId))).error,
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
  cambios: Partial<Pick<Conversation, 'estado' | 'prioridad' | 'modoControl' | 'categoria' | 'resumenIa' | 'agenteResponsable' | 'etiquetas'>>,
): Promise<void> {
  const db = asegurarCliente();
  const fila: Record<string, unknown> = {};
  if (cambios.estado) fila.estado = cambios.estado;
  if (cambios.prioridad) fila.prioridad = cambios.prioridad;
  if (cambios.modoControl) fila.modo_control = cambios.modoControl;
  if (cambios.categoria !== undefined) fila.categoria = cambios.categoria || null;
  if (cambios.resumenIa !== undefined) fila.resumen_ia = cambios.resumenIa;
  if (cambios.agenteResponsable !== undefined) fila.agente_responsable = cambios.agenteResponsable;
  if (cambios.etiquetas !== undefined) fila.etiquetas = cambios.etiquetas;
  if (Object.keys(fila).length === 0) return;
  asegurarOk((await db.from('conversaciones').update(fila).eq('id', id)).error, 'Actualizar conversación');
}

export async function insertarOportunidadRemota(oportunidad: Opportunity, workspaceId?: string): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('oportunidades').insert(oportunidadAFila(oportunidad, workspaceId))).error,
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

/**
 * Siembra los extras de la demo en un workspace nuevo: agentes preset,
 * tareas de ejemplo, base de conocimiento de Comercial Nova México,
 * workflows de automatización (inactivos) y registro de canales.
 * Best-effort por bloque: un fallo no debe tumbar la carga principal.
 */
export async function sembrarExtrasSiVacio(workspaceId: string): Promise<void> {
  const db = asegurarCliente();

  // ¿Ya hay agentes? Entonces los extras ya se sembraron.
  const { count } = await db.from('agents').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId);
  if ((count ?? 0) > 0) return;

  const agentes = [
    { nombre: 'Recepción', descripcion: 'Identifica intención y deriva al especialista correcto.', objetivo: 'Clasificar y encaminar cada mensaje entrante.', instrucciones: 'Saluda, identifica la intención (ventas, soporte, facturación, queja, información) y deriva sin responder fuera de tu alcance.', proveedor: 'local', modelo: '', herramientas: [], canales: [], limite_pasos: 3, reglas_escalamiento: 'Escala a humano si detecta queja, urgencia alta o falta de datos.', estado: 'activo' },
    { nombre: 'Ventas', descripcion: 'Responde dudas comerciales y recopila datos del prospecto.', objetivo: 'Calificar prospectos y preparar la cotización.', instrucciones: 'Responde solo con el catálogo y precios de la base de conocimiento. Pide nombre, empresa y necesidad antes de cotizar.', proveedor: 'local', modelo: '', herramientas: ['crm_buscar_contactos', 'crm_listar_oportunidades'], canales: ['WhatsApp', 'Instagram', 'Facebook', 'Página web'], limite_pasos: 6, reglas_escalamiento: 'Escala descuentos, reembolsos y compromisos a un humano.', estado: 'activo' },
    { nombre: 'Soporte', descripcion: 'Responde preguntas de producto/servicio con la base de conocimiento.', objetivo: 'Resolver dudas habituales sin inventar.', instrucciones: 'Si la respuesta no está en la base de conocimiento, dilo y escala. Nunca inventes políticas.', proveedor: 'local', modelo: '', herramientas: [], canales: ['WhatsApp', 'Telegram', 'Página web'], limite_pasos: 5, reglas_escalamiento: 'Escala si no encuentra información suficiente en 1 intento.', estado: 'activo' },
    { nombre: 'Clasificador', descripcion: 'Clasifica conversaciones con salida estructurada validada.', objetivo: 'Etiquetar categoría, urgencia y sentimiento.', instrucciones: 'Devuelve solo el JSON del esquema de clasificación.', proveedor: 'local', modelo: '', herramientas: [], canales: [], limite_pasos: 2, reglas_escalamiento: 'Categoría Quejas o urgencia alta → aviso a supervisor.', estado: 'activo' },
    { nombre: 'Seguimiento', descripcion: 'Detecta conversaciones sin atender y tareas vencidas.', objetivo: 'Que ninguna oportunidad quede abandonada.', instrucciones: 'Revisa tareas vencidas y conversaciones abiertas sin respuesta reciente y genera recordatorios.', proveedor: 'local', modelo: '', herramientas: ['crm_listar_tareas', 'crm_listar_conversaciones'], canales: [], limite_pasos: 4, reglas_escalamiento: 'Si una oportunidad lleva más de 7 días sin movimiento, escala al responsable.', estado: 'borrador' },
    { nombre: 'Analista', descripcion: 'Consulta métricas autorizadas del CRM y resume resultados.', objetivo: 'Reportes claros para la dirección.', instrucciones: 'Usa solo las métricas devueltas por las herramientas. Cita siempre los números de la fuente.', proveedor: 'local', modelo: '', herramientas: ['crm_resumen', 'crm_listar_oportunidades'], canales: [], limite_pasos: 4, reglas_escalamiento: 'No compartas datos fuera del workspace solicitante.', estado: 'borrador' },
    { nombre: 'Orquestador', descripcion: 'Coordina especialistas y decide el flujo por petición.', objetivo: 'Encaminar cada caso al agente correcto sin bucles.', instrucciones: 'Máximo 2 delegaciones por petición. Si hay duda, escala a humano.', proveedor: 'local', modelo: '', herramientas: [], canales: [], limite_pasos: 3, reglas_escalamiento: 'Incertidumbre alta o acción sensible → humano.', estado: 'borrador' },
  ];
  await db.from('agents').insert(agentes.map((a) => ({ workspace_id: workspaceId, ...a })));

  const { data: primerContacto } = await db.from('contactos').select('id')
    .eq('workspace_id', workspaceId).limit(1).maybeSingle();
  const contactoId = (primerContacto as { id?: string } | null)?.id ?? null;
  await db.from('tasks').insert([
    { workspace_id: workspaceId, titulo: 'Llamar a prospecto interesado', descripcion: 'Dar seguimiento al primer contacto de la demo.', prioridad: 'alta', contacto_id: contactoId },
    { workspace_id: workspaceId, titulo: 'Enviar cotización pendiente', descripcion: 'Preparar cotización con el catálogo vigente.', prioridad: 'media', contacto_id: contactoId },
    { workspace_id: workspaceId, titulo: 'Revisar conversaciones de quejas', descripcion: 'Priorizar casos de queja sin respuesta.', prioridad: 'alta' },
  ]);

  const { data: kb } = await db.from('knowledge_bases').insert({
    workspace_id: workspaceId,
    nombre: 'Comercial Nova México — Productos y servicios',
    descripcion: 'Catálogo y políticas ficticias de la empresa demo.',
  }).select('*').single();
  if (kb) {
    const baseId = (kb as { id: string }).id;
    const documentos = [
      {
        titulo: 'Catálogo de productos y servicios (demo)',
        contenido:
          'Comercial Nova México vende equipos de punto de venta, software de inventario y servicios de instalación.\n\nPrecios de referencia: terminal de punto de venta $12,900 MXN; software de inventario $490 MXN/mes por sucursal; instalación y capacitación $2,500 MXN por visita.\n\nHorario de atención: lunes a viernes 9:00–18:00, sábados 9:00–13:00.',
      },
      {
        titulo: 'Políticas de garantía y devoluciones (demo)',
        contenido:
          'Garantía de 12 meses en equipos contra defectos de fábrica.\n\nDevoluciones dentro de los primeros 14 días con equipo cerrado; los reembolsos requieren aprobación de un supervisor.\n\nEl soporte técnico responde en horario laboral; las urgencias fuera de horario se atienden el siguiente día hábil.',
      },
    ];
    for (const doc of documentos) {
      const { data: creado } = await db.from('knowledge_documents').insert({
        workspace_id: workspaceId, base_id: baseId, titulo: doc.titulo, tipo: 'texto',
        contenido: doc.contenido, fuente: 'Demo Comercial Nova México',
      }).select('id').single();
      const docId = (creado as { id: string }).id;
      const trozos = doc.contenido.split('\n\n').filter((t) => t.trim().length > 0);
      await db.from('knowledge_chunks').insert(
        trozos.map((contenido, orden) => ({
          workspace_id: workspaceId, base_id: baseId, documento_id: docId, orden, contenido,
        })),
      );
      // Vincula la KB con el agente de soporte por defecto si existe
      await db.from('agents').update({ base_conocimiento_id: baseId })
        .eq('workspace_id', workspaceId).eq('nombre', 'Soporte');
    }
  }

  await db.from('automation_workflows').insert([
    { workspace_id: workspaceId, nombre: 'Clasificador de clientes', descripcion: 'Mensaje recibido → IA estructurada → etiqueta y asignación en el CRM.', disparador: 'mensaje.recibido', estado: 'inactivo', configuracion: { plantilla: 'integrations/n8n/ejemplo-workflow.json' } },
    { workspace_id: workspaceId, nombre: 'Atención inteligente', descripcion: 'Mensaje → intención → conocimiento → respuesta o escalamiento humano.', disparador: 'mensaje.recibido', estado: 'inactivo', configuracion: {} },
    { workspace_id: workspaceId, nombre: 'Seguimiento comercial', descripcion: 'Programado: oportunidades sin movimiento → tarea al responsable.', disparador: 'programado', estado: 'inactivo', configuracion: {} },
  ]);

  await db.from('integration_connections').insert([
    { workspace_id: workspaceId, proveedor: 'telegram', estado: 'no_configurada' },
    { workspace_id: workspaceId, proveedor: 'whatsapp', estado: 'no_configurada' },
    { workspace_id: workspaceId, proveedor: 'facebook', estado: 'no_configurada' },
    { workspace_id: workspaceId, proveedor: 'instagram', estado: 'no_configurada' },
    { workspace_id: workspaceId, proveedor: 'paginaWeb', estado: 'modo_prueba' },
  ]);
}

export async function cambiarEtapaRemota(id: string, etapa: OpportunityStage): Promise<void> {
  const db = asegurarCliente();
  asegurarOk(
    (await db.from('oportunidades').update({ etapa }).eq('id', id)).error,
    'Cambiar etapa',
  );
}
