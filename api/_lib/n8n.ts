import { createHmac } from 'node:crypto';
import { cabecera, secretoCoincide, type ApiRequest } from './http.js';

/**
 * Integración con n8n (dos direcciones):
 * - SALIDA: despacharEventoN8n() hace POST a N8N_WEBHOOK_URL con firma HMAC.
 * - ENTRADA: verificarSecretoEntrante() valida el secreto que n8n envía
 *   en el endpoint /api/webhooks/n8n (cabecera X-CRM-Webhook-Secret o Bearer).
 */

export function secretoN8n(): string | undefined {
  return process.env.N8N_WEBHOOK_SECRET || process.env.CRM_WEBHOOK_SECRET || undefined;
}

export function verificarSecretoEntrante(req: ApiRequest): boolean {
  const esperado = secretoN8n();
  if (!esperado) return false;
  const auth = cabecera(req, 'authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : undefined;
  return (
    secretoCoincide(cabecera(req, 'x-crm-webhook-secret'), esperado) ||
    secretoCoincide(bearer, esperado)
  );
}

export async function despacharEventoN8n(
  evento: string,
  datos: Record<string, unknown>,
): Promise<boolean> {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) return false;
  const cuerpo = JSON.stringify({ evento, emitidoEn: new Date().toISOString(), datos });
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-CRM-Event': evento,
  };
  const secreto = secretoN8n();
  if (secreto) {
    headers['X-CRM-Signature'] =
      'sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex');
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: cuerpo,
      signal: AbortSignal.timeout(5000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}
