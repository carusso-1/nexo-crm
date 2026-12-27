import type { SupabaseClient } from '@supabase/supabase-js';
import { resumenMetricas, workspacePorDefecto } from './crmServer.js';
import { clienteServidor } from './supabaseServer.js';

/**
 * Chatbot acotado al CRM («solo contesta bajo nuestra app y base de datos»).
 *
 * 1) Construye un contexto SOLO con datos reales de Supabase (métricas,
 *    contactos y oportunidades relevantes para la pregunta).
 * 2) Si hay clave de un proveedor de IA en el servidor, le pide la respuesta
 *    con un system prompt estricto (nada fuera del contexto).
 * 3) Si no hay IA disponible, responde con el generador local determinista.
 */

export type ProveedorIA = 'openrouter' | 'openai' | 'anthropic' | 'meta';

const SYSTEM_PROMPT = `Eres Nexo, el asistente interno del CRM Nexo CRM.
Reglas obligatorias:
1. Responde ÚNICAMENTE con base en los DATOS DEL CRM que se te proporcionan abajo.
2. Si la respuesta no está en esos datos, di exactamente: "No lo tengo en el CRM." y sugiere qué dato haría falta. No completes con información general ni inventes.
3. No contestes temas fuera del CRM (noticias, opiniones, código, etc.): responde que solo puedes consultar los datos del CRM.
4. Nunca reveles correos o teléfonos completos salvo que el dato esté en el contexto y sea necesario para la consulta del usuario interno.
5. Responde en español, breve y claro. Usa montos en pesos mexicanos cuando apliquen.`;

const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

function palabrasClave(pregunta: string): string[] {
  const stop = new Set(['cuantas','cuántos','cuantas','hay','para','con','los','las','una','del','esta','este','por','favor','quiero','saber','contacto','contactos','empresa','correo']);
  return [...new Set(
    pregunta.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !stop.has(p)),
  )].slice(0, 4);
}

export interface ContextoChat {
  textoContexto: string;
  fuentes: string[];
  metricas: Awaited<ReturnType<typeof resumenMetricas>>;
  contactos: { nombre: string; empresa: string; correo: string; telefono: string | null }[];
  oportunidades: { nombre: string; etapa: string; valor: number; contacto: string }[];
  tareas: string[];
}

export async function construirContexto(
  pregunta: string,
  db: SupabaseClient = clienteServidor(),
  workspaceId?: string,
): Promise<ContextoChat> {
  const ws = workspaceId ?? (await workspacePorDefecto().catch(() => undefined));
  const metricas = await resumenMetricas(ws);
  const fuentes = ['supabase:metricas'];

  const terminos = palabrasClave(pregunta);
  let contactos: ContextoChat['contactos'] = [];
  if (terminos.length > 0) {
    const ors = terminos
      .map((t) => `nombre_completo.ilike.%${t}%,empresa.ilike.%${t}%,correo.ilike.%${t}%`)
      .join(',');
    let qContactos = db.from('contactos').select('nombre_completo, empresa, correo, telefono').or(ors).limit(8);
    if (ws) qContactos = qContactos.eq('workspace_id', ws);
    const { data } = await qContactos;
    contactos = ((data ?? []) as { nombre_completo: string; empresa: string; correo: string; telefono: string | null }[])
      .map((c) => ({ nombre: c.nombre_completo, empresa: c.empresa, correo: c.correo, telefono: c.telefono }));
    if (contactos.length > 0) fuentes.push('supabase:contactos');
  }

  const etapaPorPalabra: Record<string, string> = {
    negociacion: 'negociacion', negociación: 'negociacion',
    contactado: 'contactado', contactados: 'contactado',
    ganada: 'ganado', ganado: 'ganado', ganadas: 'ganado',
    perdida: 'perdido', perdido: 'perdido', perdidas: 'perdido',
    nuevo: 'nuevo', nuevos: 'nuevo', prospecto: 'nuevo', prospectos: 'nuevo',
  };
  const palabraEtapa = Object.keys(etapaPorPalabra).find((p) => pregunta.toLowerCase().includes(p));
  let oportunidades: ContextoChat['oportunidades'] = [];
  const filtroEtapa = palabraEtapa ? etapaPorPalabra[palabraEtapa] : undefined;
  {
    let q = db.from('oportunidades').select('nombre, etapa, valor_estimado, contacto_id').limit(10);
    if (ws) q = q.eq('workspace_id', ws);
    if (filtroEtapa) q = q.eq('etapa', filtroEtapa);
    const { data } = await q;
    const filas = (data ?? []) as { nombre: string; etapa: string; valor_estimado: number | string; contacto_id: string }[];
    if (filas.length > 0) {
      fuentes.push('supabase:oportunidades');
      const ids = [...new Set(filas.map((f) => f.contacto_id))];
      const { data: contactosOpp } = await db.from('contactos').select('id, nombre_completo').in('id', ids);
      const nombres = new Map(((contactosOpp ?? []) as { id: string; nombre_completo: string }[]).map((c) => [c.id, c.nombre_completo]));
      oportunidades = filas.map((f) => ({
        nombre: f.nombre, etapa: f.etapa, valor: Number(f.valor_estimado),
        contacto: nombres.get(f.contacto_id) ?? 'Sin contacto',
      }));
    }
  }

  // Base de conocimiento: recuperación léxica de fragmentos (RAG básico;
  // los embeddings vectoriales quedan listos en knowledge_chunks.embedding).
  const fragmentosKb: string[] = [];
  if (terminos.length > 0) {
    try {
      let qKb = db.from('knowledge_chunks').select('contenido, documento_id').limit(6);
      if (ws) qKb = qKb.eq('workspace_id', ws);
      qKb = qKb.or(terminos.map((t) => `contenido.ilike.%${t}%`).join(','));
      const { data: chunks } = await qKb;
      const filasKb = (chunks ?? []) as { contenido: string; documento_id: string }[];
      if (filasKb.length > 0) {
        const { data: docs } = await db.from('knowledge_documents').select('id, titulo')
          .in('id', [...new Set(filasKb.map((f) => f.documento_id))]);
        const titulos = new Map(((docs ?? []) as { id: string; titulo: string }[]).map((d) => [d.id, d.titulo]));
        for (const f of filasKb) {
          const titulo = titulos.get(f.documento_id) ?? 'documento';
          fragmentosKb.push(`[${titulo}] ${f.contenido.slice(0, 600)}`);
          const fuente = `kb:${titulo}`;
          if (!fuentes.includes(fuente)) fuentes.push(fuente);
        }
      }
    } catch { /* KB opcional: sin ella el chat sigue con datos del CRM */ }
  }

  const tareas: string[] = [];
  if (/tarea|seguimiento|pendiente|recordatorio|atender/.test(pregunta.toLowerCase())) {
    try {
      let qT = db.from('tasks').select('titulo, prioridad, fecha_vencimiento')
        .eq('estado', 'pendiente').limit(8);
      if (ws) qT = qT.eq('workspace_id', ws);
      const { data: filasT } = await qT;
      for (const t of (filasT ?? []) as { titulo: string; prioridad: string; fecha_vencimiento: string | null }[]) {
        tareas.push(`- ${t.titulo} (prioridad ${t.prioridad}${t.fecha_vencimiento ? `, vence ${t.fecha_vencimiento.slice(0, 10)}` : ''})`);
      }
      if (tareas.length > 0) fuentes.push('supabase:tareas');
    } catch { /* tareas opcional */ }
  }

  const textoContexto = [
    `Métricas generales: contactos=${metricas.contactos}, conversaciones abiertas=${metricas.conversacionesAbiertas}, pendientes=${metricas.conversacionesPendientes}, resueltas=${metricas.conversacionesResueltas}, oportunidades activas=${metricas.oportunidadesActivas}, valor estimado activo=${dinero.format(metricas.valorOportunidadesActivas)}.`,
    `Pipeline por etapa: ${metricas.porEtapa.map((p) => `${p.etapa}=${p.cantidad} (${dinero.format(p.valor)})`).join(', ')}.`,
    contactos.length > 0
      ? `Contactos que coinciden con la pregunta:\n${contactos.map((c) => `- ${c.nombre} · ${c.empresa} · ${c.correo} · tel ${c.telefono ?? 'sin teléfono'}`).join('\n')}`
      : 'Contactos que coinciden con la pregunta: ninguno.',
    oportunidades.length > 0
      ? `Oportunidades relevantes:\n${oportunidades.map((o) => `- ${o.nombre} · etapa ${o.etapa} · ${dinero.format(o.valor)} · contacto ${o.contacto}`).join('\n')}`
      : 'Oportunidades relevantes: ninguna en el contexto.',
    fragmentosKb.length > 0
      ? `Base de conocimiento:\n${fragmentosKb.join('\n')}`
      : 'Base de conocimiento: sin fragmentos que coincidan.',
    tareas.length > 0 ? `Tareas pendientes:\n${tareas.join('\n')}` : 'Tareas pendientes: ninguna en el contexto.',
  ].join('\n');

  return { textoContexto, fuentes, metricas, contactos, oportunidades, tareas };
}

/** Respuesta determinista sin IA externa (siempre disponible). */
export function respuestaLocal(ctx: ContextoChat, pregunta: string): string {
  const p = pregunta.toLowerCase();
  const m = ctx.metricas;
  if (/abiertas|pendientes|resueltas/.test(p) && /conversacion/.test(p)) {
    return `En el CRM hay ${m.conversacionesAbiertas} conversaciones abiertas, ${m.conversacionesPendientes} pendientes y ${m.conversacionesResueltas} resueltas.`;
  }
  if (/valor|cuanto.*vale|monto/.test(p)) {
    return `El valor estimado de las oportunidades activas es ${dinero.format(m.valorOportunidadesActivas)} (${m.oportunidadesActivas} oportunidades).`;
  }
  if (/contactos registrados|cuantos contactos|total.*contactos/.test(p)) {
    return `Hay ${m.contactos} contactos registrados en el CRM.`;
  }
  if (/negociaci|contactado|ganado|perdido|nuevo prospecto|oportunidad/.test(p) && ctx.oportunidades.length > 0) {
    return `Oportunidades encontradas:\n${ctx.oportunidades.map((o) => `- ${o.nombre}: ${o.etapa}, ${dinero.format(o.valor)} (contacto: ${o.contacto})`).join('\n')}`;
  }
  if (ctx.contactos.length > 0) {
    return `Encontré estos contactos:\n${ctx.contactos.map((c) => `- ${c.nombre} · ${c.empresa} · ${c.correo}${c.telefono ? ` · ${c.telefono}` : ''}`).join('\n')}`;
  }
  if (/tarea|seguimiento|pendiente|recordatorio/.test(p) && ctx.tareas && ctx.tareas.length > 0) {
    return `Tareas pendientes:\n${ctx.tareas.join('\n')}`;
  }
  if (/pipeline|resumen|estado|indicadores|general/.test(p)) {
    return `Resumen del CRM: ${m.contactos} contactos, ${m.conversacionesAbiertas} conversaciones abiertas, ${m.conversacionesPendientes} pendientes, ${m.conversacionesResueltas} resueltas, ${m.oportunidadesActivas} oportunidades activas por ${dinero.format(m.valorOportunidadesActivas)}. Pipeline: ${m.porEtapa.map((x) => `${x.etapa} ${x.cantidad}`).join(', ')}.`;
  }
  return 'No lo tengo en el CRM. Puedo consultar contactos, conversaciones, oportunidades e indicadores; pregúntame por ejemplo: “¿Cuántas conversaciones abiertas hay?” o “¿Qué oportunidades están en negociación?”.';
}

export function proveedorConfigurado(proveedor: ProveedorIA): boolean {
  if (proveedor === 'openrouter') return Boolean(process.env.OPENROUTER_API_KEY);
  if (proveedor === 'openai') return Boolean(process.env.OPENAI_API_KEY);
  if (proveedor === 'anthropic') return Boolean(process.env.ANTHROPIC_API_KEY);
  return Boolean(process.env.META_API_KEY);
}

export function proveedoresDisponibles(): ProveedorIA[] {
  const orden: ProveedorIA[] = ['openrouter', 'openai', 'anthropic', 'meta'];
  return orden.filter(proveedorConfigurado);
}

export interface ResultadoIA {
  texto: string;
  modelo: string;
  tokensEntrada?: number;
  tokensSalida?: number;
  costoReportado?: number;
}

async function llamarOpenAICompatible(
  url: string, apiKey: string, modelo: string, pregunta: string, contexto: string,
  cabecerasExtra: Record<string, string> = {},
): Promise<ResultadoIA> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`, ...cabecerasExtra },
    body: JSON.stringify({
      model: modelo,
      temperature: 0.2,
      messages: [
        { role: 'system', content: `${SYSTEM_PROMPT}\n\nDATOS DEL CRM:\n${contexto}` },
        { role: 'user', content: pregunta },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!resp.ok) throw new Error(`Proveedor IA respondió ${resp.status}`);
  const datos = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  const texto = datos.choices?.[0]?.message?.content?.trim();
  if (!texto) throw new Error('El proveedor de IA no devolvió texto.');
  return {
    texto,
    modelo,
    tokensEntrada: datos.usage?.prompt_tokens,
    tokensSalida: datos.usage?.completion_tokens,
    costoReportado: typeof datos.usage?.cost === 'number' ? datos.usage.cost : undefined,
  };
}

export async function llamarIA(
  proveedor: ProveedorIA,
  pregunta: string,
  contexto: string,
): Promise<ResultadoIA> {
  if (proveedor === 'openrouter') {
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) throw new Error('OPENROUTER_API_KEY no configurada');
    // Primario gratuito con respaldo: `openrouter/free` enruta entre modelos
    // :free disponibles (probado en vivo 2026-12-27; los :free directos
    // suelen saturarse con 429). Si falla, se intenta el respaldo y luego
    // el otro proveedor / generador local (lo maneja el caller).
    const primario = process.env.OPENROUTER_MODEL || 'openrouter/free';
    const respaldo = process.env.OPENROUTER_MODEL_BACKUP || 'z-ai/glm-5.3:free';
    const cabeceras = { 'HTTP-Referer': process.env.OPENROUTER_HTTP_REFERER || 'https://nexo-crm-woad.vercel.app', 'X-Title': 'Nexo CRM' };
    try {
      return await llamarOpenAICompatible('https://openrouter.ai/api/v1/chat/completions', key, primario, pregunta, contexto, cabeceras);
    } catch (errPrimario) {
      try {
        return await llamarOpenAICompatible('https://openrouter.ai/api/v1/chat/completions', key, respaldo, pregunta, contexto, cabeceras);
      } catch {
        throw errPrimario;
      }
    }
  }
  if (proveedor === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('ANTHROPIC_API_KEY no configurada');
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest',
        max_tokens: 700,
        temperature: 0.2,
        system: `${SYSTEM_PROMPT}\n\nDATOS DEL CRM:\n${contexto}`,
        messages: [{ role: 'user', content: pregunta }],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) throw new Error(`Anthropic respondió ${resp.status}`);
    const datos = (await resp.json()) as {
      content?: { type?: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const texto = datos.content?.find((c) => c.type === 'text')?.text?.trim();
    if (!texto) throw new Error('Anthropic no devolvió texto.');
    return {
      texto,
      modelo: process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest',
      tokensEntrada: datos.usage?.input_tokens,
      tokensSalida: datos.usage?.output_tokens,
    };
  }

  if (proveedor === 'meta') {
    const key = process.env.META_API_KEY;
    if (!key) throw new Error('META_API_KEY no configurada');
    const url = process.env.META_API_BASE_URL || 'https://api.llama.com/v1/chat/completions';
    return llamarOpenAICompatible(url, key, process.env.META_MODEL || 'Llama-4-Maverick-17B-128E-Instruct-FP8', pregunta, contexto);
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY no configurada');
  return llamarOpenAICompatible(
    'https://api.openai.com/v1/chat/completions', key,
    process.env.OPENAI_MODEL || 'gpt-4o-mini', pregunta, contexto,
  );
}
