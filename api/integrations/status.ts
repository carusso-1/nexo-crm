import { aplicarCors, sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

/**
 * GET /api/integrations/status
 * Devuelve SOLO booleanos de configuración (nunca valores secretos).
 * Lo consume la sección Integraciones del CRM.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Método no permitido.' });
    return;
  }
  const tiene = (...nombres: string[]) => nombres.some((n) => Boolean(process.env[n]));
  sendJson(res, 200, {
    ok: true,
    canales: {
      whatsapp: tiene('WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'),
      facebook: tiene('META_PAGE_TOKEN'),
      instagram: tiene('META_PAGE_TOKEN'),
      telegram: tiene('TELEGRAM_BOT_TOKEN'),
      paginaWeb: true,
      n8n: tiene('N8N_WEBHOOK_URL'),
      firmaMeta: tiene('META_APP_SECRET'),
    },
    ia: {
      openrouter: tiene('OPENROUTER_API_KEY'),
      openai: tiene('OPENAI_API_KEY'),
      anthropic: tiene('ANTHROPIC_API_KEY'),
      meta: tiene('META_API_KEY'),
    },
    apiRest: tiene('CRM_API_KEY'),
    mcp: tiene('CRM_API_KEY'),
    supabase: tiene('SUPABASE_URL', 'VITE_SUPABASE_URL'),
  });
}
