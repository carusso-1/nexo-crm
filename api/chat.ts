import {
  construirContexto,
  llamarIA,
  proveedoresDisponibles,
  respuestaLocal,
  type ProveedorIA,
} from './_lib/chatCore.js';
import { workspacePorDefecto } from './_lib/crmServer.js';
import {
  aplicarCors,
  cabecera,
  leerJson,
  limiteAlcanzado,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';
import { clienteAnonimo, clienteServidor } from './_lib/supabaseServer.js';

/**
 * POST /api/chat { mensaje, proveedor? }
 * Chatbot ACOTADO al CRM: responde solo con datos reales de Supabase.
 * - Con clave de IA (OpenRouter/OpenAI/Anthropic/Meta) usa el modelo.
 * - Sin clave (o si el presupuesto se agotó) usa el generador local.
 * - Si la app envía el JWT del usuario (Authorization: Bearer <jwt>),
 *   el contexto se limita a su workspace. Cada ejecución queda en agent_runs.
 */

async function workspaceDesdeJwt(req: ApiRequest): Promise<string | undefined> {
  const auth = cabecera(req, 'authorization') || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : undefined;
  if (!token) return undefined;
  try {
    const anon = clienteAnonimo();
    const { data } = await anon.auth.getUser(token);
    if (!data.user) return undefined;
    const { data: membresia } = await anon
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', data.user.id)
      .order('fecha_creacion', { ascending: true })
      .limit(1)
      .maybeSingle();
    return (membresia as { workspace_id?: string } | null)?.workspace_id;
  } catch {
    return undefined;
  }
}

async function costoDelMes(workspaceId: string): Promise<number> {
  try {
    const db = clienteServidor();
    const inicio = new Date();
    inicio.setDate(1);
    inicio.setHours(0, 0, 0, 0);
    const { data } = await db.from('agent_runs').select('costo_reportado')
      .eq('workspace_id', workspaceId).gte('fecha', inicio.toISOString());
    return ((data ?? []) as { costo_reportado: number | string | null }[])
      .reduce((s, r) => s + (Number(r.costo_reportado) || 0), 0);
  } catch {
    return 0;
  }
}

async function registrarRun(datos: {
  workspaceId: string;
  proveedor: string;
  modelo: string;
  estado: 'ok' | 'local' | 'bloqueado_presupuesto' | 'error';
  tokensEntrada?: number;
  tokensSalida?: number;
  costoReportado?: number;
  duracionMs?: number;
}): Promise<void> {
  try {
    await clienteServidor().from('agent_runs').insert({
      workspace_id: datos.workspaceId,
      proveedor: datos.proveedor,
      modelo: datos.modelo,
      evento: 'chat',
      estado: datos.estado,
      tokens_entrada: datos.tokensEntrada ?? null,
      tokens_salida: datos.tokensSalida ?? null,
      costo_reportado: datos.costoReportado ?? null,
      duracion_ms: datos.duracionMs ?? null,
    });
  } catch { /* el registro nunca debe romper el chat */ }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método no permitido (usa POST).' });
    return;
  }
  if (limiteAlcanzado(req, 'chat', 20)) {
    sendJson(res, 429, { error: 'Demasiadas preguntas seguidas. Espera un minuto.' });
    return;
  }
  const inicio = Date.now();
  try {
    const body = await leerJson<{ mensaje?: unknown; proveedor?: unknown }>(req);
    const mensaje = typeof body.mensaje === 'string' ? body.mensaje.trim() : '';
    if (!mensaje || mensaje.length > 1000) {
      sendJson(res, 400, { error: 'Escribe una pregunta de hasta 1000 caracteres.' });
      return;
    }
    const pedido =
      body.proveedor === 'openrouter' || body.proveedor === 'openai' ||
      body.proveedor === 'anthropic' || body.proveedor === 'meta'
        ? (body.proveedor as ProveedorIA)
        : undefined;

    const wsJwt = await workspaceDesdeJwt(req).catch(() => undefined);
    const ws = wsJwt ?? (await workspacePorDefecto().catch(() => undefined));
    const ctx = await construirContexto(mensaje, clienteServidor(), ws);

    // Presupuesto mensual opcional (solo corta la IA externa; el local sigue)
    const presupuesto = Number(process.env.AI_BUDGET_MONTHLY_USD || '');
    const sinPresupuesto = Number.isFinite(presupuesto) && presupuesto > 0 && ws
      ? (await costoDelMes(ws)) >= presupuesto
      : false;
    if (sinPresupuesto && ws) {
      await registrarRun({ workspaceId: ws, proveedor: 'local', modelo: 'generador-local', estado: 'bloqueado_presupuesto' });
    }

    const disponibles = sinPresupuesto ? [] : proveedoresDisponibles();
    const orden: ProveedorIA[] = pedido
      ? [pedido, ...disponibles.filter((p) => p !== pedido)]
      : disponibles;

    for (const proveedor of orden) {
      try {
        const resultado = await llamarIA(proveedor, mensaje, ctx.textoContexto);
        if (ws) {
          await registrarRun({
            workspaceId: ws, proveedor, modelo: resultado.modelo, estado: 'ok',
            tokensEntrada: resultado.tokensEntrada, tokensSalida: resultado.tokensSalida,
            costoReportado: resultado.costoReportado, duracionMs: Date.now() - inicio,
          });
        }
        sendJson(res, 200, {
          respuesta: resultado.texto,
          modo: `ia-${proveedor}`,
          fuentes: ctx.fuentes,
          proveedor,
          modelo: resultado.modelo,
        });
        return;
      } catch {
        // cae al siguiente proveedor o al generador local
      }
    }

    if (ws) {
      await registrarRun({
        workspaceId: ws, proveedor: 'local', modelo: 'generador-local',
        estado: 'local', duracionMs: Date.now() - inicio,
      });
    }
    sendJson(res, 200, {
      respuesta: respuestaLocal(ctx, mensaje),
      modo: 'local',
      fuentes: ctx.fuentes,
      proveedor: null,
      aviso: sinPresupuesto
        ? 'Presupuesto mensual de IA alcanzado: respuesta local solo con datos del CRM.'
        : disponibles.length === 0
          ? 'Sin claves de IA en el servidor: respuesta generada localmente solo con datos del CRM.'
          : 'Los proveedores de IA no respondieron: respuesta generada localmente con datos del CRM.',
    });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    sendJson(res, 500, { error: detalle });
  }
}
