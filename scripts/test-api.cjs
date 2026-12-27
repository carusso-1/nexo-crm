/**
 * Pruebas locales de las funciones serverless (api/) sin levantar Vercel.
 * Uso: npm.cmd run test:api
 * Lee .env.local para apuntar a tu Supabase y usa secretos de prueba locales.
 * Crea UNA conversación web y UN contacto de prueba-API identificables en la demo.
 */
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

// --- Entorno de prueba ---
const envLocal = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
for (const linea of envLocal.split(/\r?\n/)) {
  const idx = linea.indexOf('=');
  if (idx > 0) process.env[linea.slice(0, idx).trim()] = linea.slice(idx + 1).trim();
}
// Service role local (solo en memoria del proceso) para que el servidor
// pueda escribir pese a RLS por workspace. Nunca se imprime.
try {
  const { execFileSync } = require('node:child_process');
  const cli = process.env.SUPABASE_CLI_PATH || 'C:\\Users\\yoga\\AppData\\Local\\Temp\\opencode\\bin\\supabase.exe';
  const ref = new URL(process.env.VITE_SUPABASE_URL).hostname.split('.')[0];
  const crudo = execFileSync(cli, ['projects', 'api-keys', `--remote=${ref}`, '-o', 'json', '--reveal'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const claves = JSON.parse(crudo);
  const secreta = (Array.isArray(claves) ? claves : []).find((k) => k.type === 'secret');
  if (secreta?.api_key) process.env.SUPABASE_SERVICE_ROLE_KEY = secreta.api_key;
} catch (e) {
  console.log('  (sin service role local; las escrituras del servidor pueden fallar por RLS)');
}
process.env.CRM_API_KEY = 'test-key-local-nexo-123';
process.env.TELEGRAM_WEBHOOK_SECRET = 'test-telegram-secret';
process.env.META_WEBHOOK_VERIFY_TOKEN = 'test-verify-token';
process.env.META_APP_SECRET = 'test-meta-secret';
process.env.N8N_WEBHOOK_SECRET = 'test-n8n-secret';
delete process.env.OPENROUTER_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.META_API_KEY;

const cargar = (rel) => require(path.join(__dirname, '..', 'dist-server', rel)).default;

function invocar(handler, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const texto = body === undefined ? '' : JSON.stringify(body);
    const req = Readable.from(texto ? [Buffer.from(texto)] : []);
    req.method = method;
    req.url = url;
    req.headers = { 'content-type': 'application/json', ...headers };
    req.body = undefined;
    req.socket = { remoteAddress: '127.0.0.1' };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      getHeader(k) { return this.headers[k.toLowerCase()]; },
      end(data) {
        const crudo = data ? String(data) : '';
        let json = null;
        try { json = JSON.parse(crudo); } catch { /* texto plano */ }
        resolve({ status: this.statusCode, json, texto: crudo });
      },
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

let fallos = 0;
function comprobar(nombre, condicion, detalle = '') {
  if (condicion) {
    console.log(`  OK  ${nombre}`);
  } else {
    fallos += 1;
    console.log(`  FALLO ${nombre} ${detalle}`);
  }
}

(async () => {
  const apiKey = { authorization: `Bearer ${process.env.CRM_API_KEY}` };

  console.log('== /api/integrations/status ==');
  let r = await invocar(cargar('api/integrations/status.js'), { url: '/api/integrations/status' });
  comprobar('status 200 y paginaWeb=true', r.status === 200 && r.json.canales.paginaWeb === true, JSON.stringify(r.json));
  comprobar('sin claves IA por defecto', r.json.ia.openai === false && r.json.ia.anthropic === false);

  console.log('== /api/chat (modo local acotado) ==');
  r = await invocar(cargar('api/chat.js'), { method: 'POST', url: '/api/chat', body: { mensaje: '¿Cuántas conversaciones abiertas hay?' } });
  comprobar('chat responde modo local', r.status === 200 && r.json.modo === 'local', JSON.stringify(r.json));
  comprobar('chat menciona abiertas con número', /abiertas/i.test(r.json.respuesta || '') && /\d/.test(r.json.respuesta || ''));
  r = await invocar(cargar('api/chat.js'), { method: 'POST', url: '/api/chat', body: { mensaje: '  ' } });
  comprobar('chat vacío -> 400', r.status === 400);

  console.log('== /api/mcp ==');
  const mcp = cargar('api/mcp.js');
  r = await invocar(mcp, { method: 'POST', url: '/api/mcp', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  comprobar('mcp sin clave -> 401', r.status === 401);
  r = await invocar(mcp, { method: 'POST', url: '/api/mcp', headers: apiKey, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } } });
  comprobar('mcp initialize', r.status === 200 && r.json.result?.serverInfo?.name === 'nexo-crm', JSON.stringify(r.json).slice(0, 300));
  r = await invocar(mcp, { method: 'POST', url: '/api/mcp', headers: apiKey, body: { jsonrpc: '2.0', id: 2, method: 'tools/list' } });
  const nombres = (r.json.result?.tools || []).map((t) => t.name);
  comprobar('mcp tools/list incluye crm_*', nombres.includes('crm_resumen') && nombres.includes('crm_crear_contacto'), nombres.join(','));
  r = await invocar(mcp, { method: 'POST', url: '/api/mcp', headers: apiKey, body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'crm_resumen', arguments: {} } } });
  comprobar('mcp crm_resumen con datos', r.status === 200 && r.json.result?.structuredContent?.contactos >= 12, JSON.stringify(r.json).slice(0, 300));

  console.log('== /api/v1 (REST) ==');
  const rest = cargar('api/v1/[...path].js');
  r = await invocar(rest, { url: '/api/v1/health' });
  comprobar('health público 200', r.status === 200 && r.json.ok === true);
  r = await invocar(rest, { url: '/api/v1/metrics' });
  comprobar('metrics sin clave -> 401', r.status === 401);
  r = await invocar(rest, { url: '/api/v1/metrics', headers: apiKey });
  comprobar('metrics con clave 200', r.status === 200 && r.json.data.contactos >= 12, JSON.stringify(r.json).slice(0, 200));
  r = await invocar(rest, {
    method: 'POST', url: '/api/v1/contactos', headers: apiKey,
    body: { nombreCompleto: 'Prueba API Integraciones', correo: 'prueba-api@ejemplo.ejemplo', empresa: 'Nexo Labs (prueba)', canalOrigen: 'Referido' },
  });
  comprobar('POST contacto (201 o 409 si ya existe)', r.status === 201 || r.status === 409, `status=${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  r = await invocar(rest, { url: '/api/v1/contactos?busqueda=Prueba%20API', headers: apiKey });
  comprobar('GET buscar contacto de prueba', r.status === 200 && (r.json.data || []).length >= 1);

  console.log('== Webhooks ==');
  r = await invocar(cargar('api/webhooks/web.js'), {
    method: 'POST', url: '/api/webhooks/web',
    body: { nombre: 'Prueba Integración Web', correo: 'prueba-web@ejemplo.ejemplo', mensaje: 'Hola, es una prueba automática del webhook web de Nexo CRM.' },
  });
  comprobar('webhook web crea conversación', r.status === 200 && r.json.ok === true && Boolean(r.json.conversacionId), JSON.stringify(r.json).slice(0, 300));

  r = await invocar(cargar('api/webhooks/telegram.js'), { method: 'POST', url: '/api/webhooks/telegram', body: { message: { text: 'hola' } } });
  comprobar('telegram sin secreto correcto -> 401', r.status === 401);

  const wa = cargar('api/webhooks/whatsapp.js');
  r = await invocar(wa, { url: '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=abc123' });
  comprobar('Meta verify correcto devuelve challenge', r.status === 200 && r.texto === 'abc123', `status=${r.status} texto=${r.texto}`);
  r = await invocar(wa, { url: '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=malo&hub.challenge=abc123' });
  comprobar('Meta verify incorrecto -> 403', r.status === 403);
  r = await invocar(wa, { method: 'POST', url: '/api/webhooks/whatsapp', body: { entry: [] } });
  comprobar('Meta POST sin firma -> 401', r.status === 401);

  r = await invocar(cargar('api/webhooks/n8n.js'), { method: 'POST', url: '/api/webhooks/n8n', body: { accion: 'registrar_mensaje', mensaje: 'x' } });
  comprobar('n8n sin secreto -> 401', r.status === 401);

  console.log('== Clasificador y tareas ==');
  r = await invocar(cargar('api/agents/classify.js'), {
    method: 'POST', url: '/api/agents/classify', headers: apiKey,
    body: { mensaje: 'Estoy muy molesto, llevo tres días esperando mi factura y nadie responde, ¡esto es urgente!' },
  });
  comprobar('clasifica queja/urgencia (local)', r.status === 200 && (r.json.data?.categoria === 'Quejas' || r.json.data?.categoria === 'Urgencias'), JSON.stringify(r.json).slice(0, 260));
  r = await invocar(cargar('api/agents/classify.js'), { method: 'POST', url: '/api/agents/classify', body: { mensaje: 'hola' } });
  comprobar('clasificar sin auth -> 401', r.status === 401);

  r = await invocar(rest, {
    method: 'POST', url: '/api/v1/tareas', headers: apiKey,
    body: { titulo: 'Prueba API tarea de seguimiento', prioridad: 'alta' },
  });
  comprobar('POST tarea 201', r.status === 201, `status=${r.status}`);
  r = await invocar(rest, { url: '/api/v1/tareas?estado=pendiente', headers: apiKey });
  comprobar('GET tareas incluye la de prueba', r.status === 200 && (r.json.data || []).some((t) => t.titulo === 'Prueba API tarea de seguimiento'));

  console.log('== Telegram idempotente ==');
  const tg = cargar('api/webhooks/telegram.js');
  const payloadTg = { update_id: 987654321, message: { message_id: 555000111, text: 'Mensaje de prueba dedupe', chat: { id: 999000111 }, from: { id: 999000111, first_name: 'Prueba' } } };
  const r1 = await invocar(tg, { method: 'POST', url: '/api/webhooks/telegram', headers: { 'x-telegram-bot-api-secret-token': 'test-telegram-secret' }, body: payloadTg });
  const r2 = await invocar(tg, { method: 'POST', url: '/api/webhooks/telegram', headers: { 'x-telegram-bot-api-secret-token': 'test-telegram-secret' }, body: payloadTg });
  comprobar('telegram 1ª vez procesa o ya existía', r1.status === 200, `status=${r1.status} ${JSON.stringify(r1.json).slice(0, 160)}`);
  comprobar('telegram duplicado ignorado', r2.status === 200 && Boolean(r2.json.ignorado), JSON.stringify(r2.json).slice(0, 200));

  console.log('== /api/channels/send ==');
  r = await invocar(cargar('api/channels/send.js'), { method: 'POST', url: '/api/channels/send', body: { conversacionId: 'x', texto: 'hola' } });
  comprobar('send sin Origin permitido -> 403', r.status === 403);
  r = await invocar(cargar('api/channels/send.js'), {
    method: 'POST', url: '/api/channels/send',
    headers: { origin: 'https://nexo-crm-woad.vercel.app' },
    body: { conversacionId: '00000000-0000-0000-0000-000000000000', texto: 'hola' },
  });
  comprobar('send conversación inexistente -> 404', r.status === 404, `status=${r.status}`);

  console.log(fallos === 0 ? '\nTODO PASÓ ✔' : `\n${fallos} PRUEBA(S) FALLARON`);
  process.exit(fallos === 0 ? 0 : 1);
})().catch((err) => {
  console.error('Error en la suite:', err);
  process.exit(1);
});
