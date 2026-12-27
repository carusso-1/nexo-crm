import type { ApiRequest, ApiResponse } from './_lib/http.js';
import chatHandler from './_lib/handlers/chat.js';
import classifyHandler from './_lib/handlers/classify.js';
import sendHandler from './_lib/handlers/send.js';
import statusHandler from './_lib/handlers/status.js';
import testHandler from './_lib/handlers/test.js';
import v1Handler from './_lib/handlers/v1.js';
import mcpHandler from './_lib/handlers/mcp.js';
import telegramHandler from './_lib/handlers/telegram.js';
import webHandler from './_lib/handlers/web.js';
import n8nHandler from './_lib/handlers/n8nWebhook.js';
import whatsappHandler from './_lib/handlers/whatsapp.js';
import facebookHandler from './_lib/handlers/facebook.js';
import instagramHandler from './_lib/handlers/instagram.js';

/**
 * Dispatcher único de funciones serverless.
 * Motivo: el plan Hobby de Vercel permite máx. 12 Serverless Functions
 * por deployment; con rutas separadas `api/*` se superaba el límite.
 * Las URLs públicas NO cambian: `vercel.json` reescribe todo `/api/*`
 * hacia esta única función.
 */
type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void> | void;

const RUTAS: Array<[RegExp, Handler]> = [
  [/^\/api\/chat\/?$/, chatHandler],
  [/^\/api\/mcp\/?$/, mcpHandler],
  [/^\/api\/agents\/classify\/?$/, classifyHandler],
  [/^\/api\/channels\/send\/?$/, sendHandler],
  [/^\/api\/integrations\/status\/?$/, statusHandler],
  [/^\/api\/integrations\/test\/?$/, testHandler],
  [/^\/api\/v1(?:\/.*)?$/, v1Handler],
  [/^\/api\/webhooks\/telegram\/?$/, telegramHandler],
  [/^\/api\/telegram\/webhook\/?$/, telegramHandler],
  [/^\/api\/webhooks\/web\/?$/, webHandler],
  [/^\/api\/webhooks\/n8n\/?$/, n8nHandler],
  [/^\/api\/webhooks\/whatsapp\/?$/, whatsappHandler],
  [/^\/api\/webhooks\/facebook\/?$/, facebookHandler],
  [/^\/api\/webhooks\/instagram\/?$/, instagramHandler],
];

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const ruta = (req.url || '/').split('?')[0];
  for (const [patron, fn] of RUTAS) {
    if (patron.test(ruta)) {
      await fn(req, res);
      return;
    }
  }
  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Ruta API no encontrada.', ruta }));
}
