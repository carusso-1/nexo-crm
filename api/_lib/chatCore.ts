import type { SupabaseClient } from '@supabase/supabase-js';
import { resumenMetricas } from './crmServer.js';
import { clienteAnonimo } from './supabaseServer.js';

/**
 * Chatbot acotado al CRM («solo contesta bajo nuestra app y base de datos»).
 *
 * 1) Construye un contexto SOLO con datos reales de Supabase (métricas,
 *    contactos y oportunidades relevantes para la pregunta).
 * 2) Si hay clave de un proveedor de IA en el servidor, le pide la respuesta
 *    con un system prompt estricto (nada fuera del contexto).
 * 3) Si no hay IA disponible, responde con el generador local determinista.
 */

export type ProveedorIA = 'openai' | 'anthropic' | 'meta';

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
}

export async function construirContexto(pregunta: string, db: SupabaseClient = clienteAnonimo()): Promise<ContextoChat> {
  const metricas = await resumenMetricas();
  const fuentes = ['supabase:metricas'];

  const terminos = palabrasClave(pregunta);
  let contactos: ContextoChat['contactos'] = [];
  if (terminos.length > 0) {
    const ors = terminos
      .map((t) => `nombre_completo.ilike.%${t}%,empresa.ilike.%${t}%,correo.ilike.%${t}%`)
      .join(',');
    const { data } = await db.from('contactos').select('nombre_completo, empresa, correo, telefono').or(ors).limit(8);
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

  const textoContexto = [
    `Métricas generales: contactos=${metricas.contactos}, conversaciones abiertas=${metricas.conversacionesAbiertas}, pendientes=${metricas.conversacionesPendientes}, resueltas=${metricas.conversacionesResueltas}, oportunidades activas=${metricas.oportunidadesActivas}, valor estimado activo=${dinero.format(metricas.valorOportunidadesActivas)}.`,
    `Pipeline por etapa: ${metricas.porEtapa.map((p) => `${p.etapa}=${p.cantidad} (${dinero.format(p.valor)})`).join(', ')}.`,
    contactos.length > 0
      ? `Contactos que coinciden con la pregunta:\n${contactos.map((c) => `- ${c.nombre} · ${c.empresa} · ${c.correo} · tel ${c.telefono ?? 'sin teléfono'}`).join('\n')}`
      : 'Contactos que coinciden con la pregunta: ninguno.',
    oportunidades.length > 0
      ? `Oportunidades relevantes:\n${oportunidades.map((o) => `- ${o.nombre} · etapa ${o.etapa} · ${dinero.format(o.valor)} · contacto ${o.contacto}`).join('\n')}`
      : 'Oportunidades relevantes: ninguna en el contexto.',
  ].join('\n');

  return { textoContexto, fuentes, metricas, contactos, oportunidades };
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
  if (/pipeline|resumen|estado|indicadores|general/.test(p)) {
    return `Resumen del CRM: ${m.contactos} contactos, ${m.conversacionesAbiertas} conversaciones abiertas, ${m.conversacionesPendientes} pendientes, ${m.conversacionesResueltas} resueltas, ${m.oportunidadesActivas} oportunidades activas por ${dinero.format(m.valorOportunidadesActivas)}. Pipeline: ${m.porEtapa.map((x) => `${x.etapa} ${x.cantidad}`).join(', ')}.`;
  }
  return 'No lo tengo en el CRM. Puedo consultar contactos, conversaciones, oportunidades e indicadores; pregúntame por ejemplo: “¿Cuántas conversaciones abiertas hay?” o “¿Qué oportunidades están en negociación?”.';
}

export function proveedorConfigurado(proveedor: ProveedorIA): boolean {
  if (proveedor === 'openai') return Boolean(process.env.OPENAI_API_KEY);
  if (proveedor === 'anthropic') return Boolean(process.env.ANTHROPIC_API_KEY);
  return Boolean(process.env.META_API_KEY);
}

export function proveedoresDisponibles(): ProveedorIA[] {
  const orden: ProveedorIA[] = ['openai', 'anthropic', 'meta'];
  return orden.filter(proveedorConfigurado);
}

async function llamarOpenAICompatible(
  url: string, apiKey: string, modelo: string, pregunta: string, contexto: string,
): Promise<string> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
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
  };
  const texto = datos.choices?.[0]?.message?.content?.trim();
  if (!texto) throw new Error('El proveedor de IA no devolvió texto.');
  return texto;
}

export async function llamarIA(
  proveedor: ProveedorIA,
  pregunta: string,
  contexto: string,
): Promise<string> {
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
    const datos = (await resp.json()) as { content?: { type?: string; text?: string }[] };
    const texto = datos.content?.find((c) => c.type === 'text')?.text?.trim();
    if (!texto) throw new Error('Anthropic no devolvió texto.');
    return texto;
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
