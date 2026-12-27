import { obtenerConversacion } from '../crmServer.js';
import {
  aplicarCors,
  leerJson,
  limiteAlcanzado,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../http.js';
import { despacharEventoN8n } from '../n8n.js';
import { clienteServidor } from '../supabaseServer.js';

/**
 * POST /api/channels/send { conversacionId, texto }
 * Envío SALIENTE hacia la plataforma del canal (WhatsApp, Telegram,
 * Facebook, Instagram). El mensaje ya quedó guardado en el CRM por la UI;
 * este endpoint solo intenta entregarlo en la plataforma externa.
 *
 * Guard demo: exige Origin de nuestros dominios (la UI no tiene login todavía).
 * En producción real este endpoint debe exigir sesión/autenticación de usuario.
 */
const ORIGENES_PERMITIDOS = ['vercel.app', 'github.io', 'localhost', '127.0.0.1'];

async function enviarWhatsApp(idExterno: string, texto: string): Promise<boolean> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return false;
  const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: idExterno,
      type: 'text',
      text: { body: texto },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return resp.ok;
}

async function enviarMeta(idExterno: string, texto: string): Promise<boolean> {
  const token = process.env.META_PAGE_TOKEN;
  if (!token) return false;
  const resp = await fetch('https://graph.facebook.com/v21.0/me/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      recipient: { id: idExterno },
      messaging_type: 'RESPONSE',
      message: { text: texto },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return resp.ok;
}

async function enviarTelegram(idExterno: string, texto: string): Promise<{ ok: boolean; detalle?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, detalle: 'TELEGRAM_BOT_TOKEN no configurado en el servidor.' };
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: idExterno, text: texto }),
    signal: AbortSignal.timeout(10_000),
  });
  if (resp.ok) return { ok: true };
  const datos = (await resp.json().catch(() => ({}))) as { description?: string };
  return { ok: false, detalle: `Telegram respondió HTTP ${resp.status}: ${datos.description ?? 'sin detalle'}` };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (aplicarCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método no permitido.' });
    return;
  }
  const origen = req.headers?.origin || '';
  let hostOrigen = '';
  try { hostOrigen = new URL(origen).hostname; } catch { hostOrigen = ''; }
  if (!ORIGENES_PERMITIDOS.some((h) => hostOrigen === h || hostOrigen.endsWith(`.${h}`))) {
    sendJson(res, 403, { error: 'Origen no permitido para el envío desde el CRM (demo sin login).' });
    return;
  }
  if (limiteAlcanzado(req, 'channels-send', 60)) {
    sendJson(res, 429, { error: 'Demasiados envíos seguidos.' });
    return;
  }

  try {
    const body = await leerJson<{ conversacionId?: unknown; texto?: unknown }>(req);
    const conversacionId = typeof body.conversacionId === 'string' ? body.conversacionId : '';
    const texto = typeof body.texto === 'string' ? body.texto.trim() : '';
    if (!conversacionId || !texto) {
      sendJson(res, 400, { error: 'conversacionId y texto son obligatorios.' });
      return;
    }

    const conversacion = await obtenerConversacion(conversacionId);
    if (!conversacion) {
      sendJson(res, 404, { error: 'Conversación no encontrada.' });
      return;
    }
    const canal = conversacion.canal;

    // Control humano en SERVIDOR: una ejecución automática (cabecera
    // X-Origen-Automatico: 1) no puede enviar si la conversación no está
    // en modo autónomo. La UI (humano presente) no manda esa cabecera.
    const esAutomatico = req.headers?.['x-origen-automatico'] === '1';
    if (esAutomatico && conversacion.modoControl !== 'autonomo') {
      sendJson(res, 200, {
        ok: true,
        enviado: false,
        bloqueado: true,
        canal,
        motivo: `La conversación está en modo «${conversacion.modoControl ?? 'copiloto'}»: un agente automático no puede enviar sin aprobación humana.`,
      });
      return;
    }

    if (canal === 'Correo electrónico' || canal === 'Página web') {
      sendJson(res, 200, {
        ok: true, enviado: false, canal,
        motivo: canal === 'Página web'
          ? 'Canal web: la respuesta queda en el CRM y el widget la muestra al visitante.'
          : 'El correo real requiere un proveedor SMTP/Resend configurado (no incluido en la demo).',
      });
      return;
    }

    const db = clienteServidor();
    const { data } = await db.from('identidades_externas').select('id_externo')
      .eq('proveedor', canal).eq('contacto_id', conversacion.contactoId).maybeSingle();
    const idExterno = (data as { id_externo?: string } | null)?.id_externo;
    if (!idExterno) {
      sendJson(res, 200, {
        ok: true, enviado: false, canal,
        motivo: 'Este contacto no tiene una identidad externa vinculada en este canal.',
      });
      return;
    }

    let enviado = false;
    let detalleEnvio: string | undefined;
    if (canal === 'WhatsApp') enviado = await enviarWhatsApp(idExterno, texto);
    else if (canal === 'Telegram') {
      const resultado = await enviarTelegram(idExterno, texto);
      enviado = resultado.ok;
      detalleEnvio = resultado.detalle;
    } else enviado = await enviarMeta(idExterno, texto);

    void despacharEventoN8n('mensaje.enviado', { conversacionId, canal, texto, enviado });
    sendJson(res, 200, {
      ok: true,
      enviado,
      canal,
      motivo: enviado ? undefined : (detalleEnvio ?? 'Canal no configurado en el servidor o la plataforma rechazó el envío (revisa los tokens en Vercel).'),
    });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : 'Error interno.';
    sendJson(res, 500, { error: detalle });
  }
}
