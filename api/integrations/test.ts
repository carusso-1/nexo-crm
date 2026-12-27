import { autorizarUsuarioOApiKey } from '../_lib/authn.js';
import { workspacePorDefecto } from '../_lib/crmServer.js';
import {
  aplicarCors,
  leerJson,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';
import { clienteServidor } from '../_lib/supabaseServer.js';

/**
 * POST /api/integrations/test { canal }
 * Verifica una integración contra el proveedor real (sin exponer secretos).
 * Canales: telegram | whatsapp | facebook | instagram | openrouter | openai | anthropic | meta | n8n
 * Autenticación: JWT de usuario del CRM o CRM_API_KEY.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método no permitido (usa POST).' });
    return;
  }
  if (!(await autorizarUsuarioOApiKey(req, res))) return;

  try {
    const body = await leerJson<{ canal?: unknown }>(req);
    const canal = typeof body.canal === 'string' ? body.canal : '';
    let ok = false;
    let detalle = '';

    if (canal === 'telegram') {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) detalle = 'Falta TELEGRAM_BOT_TOKEN en Vercel.';
      else {
        const resp = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(10_000) });
        const datos = (await resp.json().catch(() => ({}))) as { ok?: boolean; result?: { username?: string } };
        ok = resp.ok && datos.ok === true;
        detalle = ok ? `Bot conectado: @${datos.result?.username ?? 'sin username'}` : `Telegram rechazó el token (HTTP ${resp.status}).`;
      }
    } else if (canal === 'whatsapp') {
      const token = process.env.WHATSAPP_TOKEN;
      const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      if (!token || !phoneId) detalle = 'Faltan WHATSAPP_TOKEN y/o WHATSAPP_PHONE_NUMBER_ID.';
      else {
        const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneId}?fields=display_phone_number,verified_name`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000),
        });
        const datos = (await resp.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: { message?: string } };
        ok = resp.ok && Boolean(datos.display_phone_number);
        detalle = ok
          ? `Número WhatsApp conectado: ${datos.verified_name ?? ''} (${datos.display_phone_number})`
          : (datos.error?.message || `Meta rechazó la solicitud (HTTP ${resp.status}).`);
      }
    } else if (canal === 'facebook' || canal === 'instagram') {
      const token = process.env.META_PAGE_TOKEN;
      if (!token) detalle = 'Falta META_PAGE_TOKEN en Vercel.';
      else {
        const resp = await fetch('https://graph.facebook.com/v21.0/me?fields=id,name', {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000),
        });
        const datos = (await resp.json().catch(() => ({}))) as { id?: string; name?: string; error?: { message?: string } };
        ok = resp.ok && Boolean(datos.id);
        detalle = ok
          ? `Página/token válido: ${datos.name ?? ''} (${datos.id})`
          : (datos.error?.message || `Meta rechazó el token (HTTP ${resp.status}).`);
      }
    } else if (canal === 'openrouter' || canal === 'openai') {
      const key = canal === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY;
      const url = canal === 'openrouter' ? 'https://openrouter.ai/api/v1/models' : 'https://api.openai.com/v1/models';
      if (!key) detalle = `Falta ${canal === 'openrouter' ? 'OPENROUTER_API_KEY' : 'OPENAI_API_KEY'} en Vercel.`;
      else {
        const resp = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
        ok = resp.ok;
        detalle = ok ? 'Clave válida: el proveedor respondió el catálogo de modelos.' : `El proveedor rechazó la clave (HTTP ${resp.status}).`;
      }
    } else if (canal === 'anthropic') {
      const key = process.env.ANTHROPIC_API_KEY;
      if (!key) detalle = 'Falta ANTHROPIC_API_KEY en Vercel.';
      else {
        const resp = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          signal: AbortSignal.timeout(10_000),
        });
        ok = resp.ok;
        detalle = ok ? 'Clave válida: Anthropic respondió el catálogo de modelos.' : `Anthropic rechazó la clave (HTTP ${resp.status}).`;
      }
    } else if (canal === 'meta') {
      const key = process.env.META_API_KEY;
      if (!key) detalle = 'Falta META_API_KEY en Vercel.';
      else {
        const base = process.env.META_API_BASE_URL || 'https://api.llama.com/v1/chat/completions';
        const url = base.replace(/\/chat\/completions$/, '/models');
        const resp = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
        ok = resp.ok;
        detalle = ok ? 'Clave válida: el endpoint de modelos respondió.' : `El endpoint Meta/Llama rechazó la clave o la URL base (HTTP ${resp.status}).`;
      }
    } else if (canal === 'n8n') {
      const url = process.env.N8N_WEBHOOK_URL;
      ok = Boolean(url);
      detalle = url
        ? 'N8N_WEBHOOK_URL configurada; los eventos salientes se firmarán con N8N_WEBHOOK_SECRET si existe.'
        : 'Falta N8N_WEBHOOK_URL en Vercel.';
    } else {
      sendJson(res, 400, { error: `Canal desconocido: ${canal}` });
      return;
    }

    // Persistir el estado verificado (best-effort)
    try {
      const ws = await workspacePorDefecto();
      await clienteServidor().from('integration_connections').upsert({
        workspace_id: ws,
        proveedor: canal,
        estado: ok ? 'conectada' : 'error',
        configuracion: {},
        ultima_verificacion: new Date().toISOString(),
        ultimo_error: ok ? '' : detalle,
      }, { onConflict: 'workspace_id,proveedor' });
    } catch { /* best-effort */ }

    sendJson(res, 200, { ok, canal, detalle });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error al verificar la integración.';
    sendJson(res, 500, { error: detalle });
  }
}
