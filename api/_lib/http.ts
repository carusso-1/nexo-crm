import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Utilidades HTTP compartidas por las funciones serverless (Vercel).
 * Solo corren en el servidor: jamás se importan desde el frontend.
 */

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}
export type ApiResponse = ServerResponse;

export function sendJson(res: ApiResponse, status: number, datos: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(datos));
}

export function sendText(res: ApiResponse, status: number, texto: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(texto);
}

/** CORS permisivo para API pública con clave (los navegadores clientes usan la clave del dueño). */
export function aplicarCors(req: ApiRequest, res: ApiResponse): boolean {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Api-Key, X-CRM-Webhook-Secret, X-Telegram-Bot-Api-Secret-Token',
  );
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

/** Lee el cuerpo crudo (bytes). Respeta un body ya parseado por el runtime (Vercel/harness). */
export async function leerCuerpoCrudo(req: ApiRequest): Promise<Buffer> {
  const previo = (req as ApiRequest).body;
  if (Buffer.isBuffer(previo)) return previo;
  if (typeof previo === 'string') return Buffer.from(previo, 'utf8');

  const partes: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    total += buf.length;
    if (total > 2 * 1024 * 1024) throw new Error('Cuerpo demasiado grande (máx. 2 MB).');
    partes.push(buf);
  }
  return Buffer.concat(partes);
}

export async function leerJson<T = Record<string, unknown>>(req: ApiRequest): Promise<T> {
  const previo = (req as ApiRequest).body;
  if (previo && typeof previo === 'object') return previo as T;
  const crudo = await leerCuerpoCrudo(req);
  if (crudo.length === 0) return {} as T;
  return JSON.parse(crudo.toString('utf8')) as T;
}

/** Comparación en tiempo constante (vía digest para igualar longitudes). */
export function secretoCoincide(recibido: string | undefined, esperado: string | undefined): boolean {
  if (!recibido || !esperado) return false;
  const a = createHash('sha256').update(recibido).digest();
  const b = createHash('sha256').update(esperado).digest();
  return timingSafeEqual(a, b);
}

export function cabecera(req: ApiRequest, nombre: string): string | undefined {
  const valor = req.headers?.[nombre.toLowerCase()];
  return Array.isArray(valor) ? valor[0] : valor;
}

/**
 * Autenticación de la API REST y del MCP:
 * Authorization: Bearer <CRM_API_KEY>  (o X-Api-Key).
 * Sin CRM_API_KEY configurada en el servidor, TODO queda cerrado (503).
 * Devuelve true si la petición puede continuar (ya respondió si no).
 */
export function requiereApiKey(req: ApiRequest, res: ApiResponse): boolean {
  const esperada = process.env.CRM_API_KEY;
  if (!esperada) {
    sendJson(res, 503, {
      error: {
        code: 'api_key_no_configurada',
        message: 'CRM_API_KEY no está configurada en el servidor (Vercel → Settings → Environment Variables).',
      },
    });
    return false;
  }
  const auth = cabecera(req, 'authorization') || '';
  const recibida =
    (auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : undefined) ||
    cabecera(req, 'x-api-key');
  if (!secretoCoincide(recibida, esperada)) {
    sendJson(res, 401, {
      error: { code: 'no_autorizado', message: 'Clave de API inválida o ausente (Authorization: Bearer <CRM_API_KEY>).' },
    });
    return false;
  }
  return true;
}

const limites = new Map<string, { count: number; reset: number }>();

/** Límite básico por IP en memoria (best-effort en serverless, se reinicia en frío). */
export function limiteAlcanzado(req: ApiRequest, clave: string, max: number, ventanaMs = 60_000): boolean {
  const ahora = Date.now();
  const ip =
    (cabecera(req, 'x-forwarded-for') || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'sin-ip';
  const id = `${clave}:${ip}`;
  const actual = limites.get(id);
  if (!actual || actual.reset < ahora) {
    limites.set(id, { count: 1, reset: ahora + ventanaMs });
    return false;
  }
  actual.count += 1;
  if (limites.size > 5000) {
    for (const [k, v] of limites) if (v.reset < ahora) limites.delete(k);
  }
  return actual.count > max;
}

export function urlDe(req: ApiRequest): URL {
  const proto = cabecera(req, 'x-forwarded-proto') || 'https';
  const host = cabecera(req, 'host') || 'localhost';
  return new URL(req.url || '/', `${proto}://${host}`);
}

export function parametro(url: URL, nombre: string): string | undefined {
  return url.searchParams.get(nombre) ?? undefined;
}
