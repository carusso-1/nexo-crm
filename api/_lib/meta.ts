import { createHmac } from 'node:crypto';
import { cabecera, secretoCoincide, type ApiRequest } from './http.js';

/**
 * Helpers para webhooks de Meta (WhatsApp Cloud API, Facebook Messenger
 * e Instagram Messaging comparten verificación y firma).
 */

export function tokenVerificacionMeta(): string | undefined {
  return (
    process.env.META_WEBHOOK_VERIFY_TOKEN ||
    process.env.WHATSAPP_VERIFY_TOKEN ||
    undefined
  );
}

export function secretoAppMeta(): string | undefined {
  return process.env.META_APP_SECRET || process.env.WHATSAPP_APP_SECRET || undefined;
}

/** Responde el handshake GET de suscripción (hub.challenge) o null si no aplica. */
export function responderVerificacionMeta(req: ApiRequest): string | null {
  const url = new URL(req.url || '/', 'https://localhost');
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  if (mode !== 'subscribe' || !challenge) return null;
  if (!secretoCoincide(token ?? undefined, tokenVerificacionMeta())) return '__RECHAZADO__';
  return challenge;
}

/** Verifica X-Hub-Signature-256 (HMAC-SHA256 con el App Secret de Meta). */
export function verificarFirmaMeta(req: ApiRequest, cuerpoCrudo: Buffer): boolean {
  const secreto = secretoAppMeta();
  if (!secreto) return false;
  const firma = cabecera(req, 'x-hub-signature-256') || '';
  const esperado =
    'sha256=' + createHmac('sha256', secreto).update(cuerpoCrudo).digest('hex');
  return secretoCoincide(firma, esperado);
}

export interface MensajeNormalizado {
  idExternoUsuario: string;
  nombre: string | undefined;
  texto: string;
  idExternoMensaje: string | undefined;
}

interface Registro { [clave: string]: unknown }
const esRegistro = (v: unknown): v is Registro => typeof v === 'object' && v !== null;
const textoDe = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 ? v : undefined;

/** Normaliza eventos de WhatsApp Cloud API. */
export function normalizarWhatsApp(payload: unknown): MensajeNormalizado[] {
  if (!esRegistro(payload)) return [];
  const salida: MensajeNormalizado[] = [];
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    if (!esRegistro(entry)) continue;
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      if (!esRegistro(change) || !esRegistro(change.value)) continue;
      const value = change.value;
      const contactos = Array.isArray(value.contacts) ? value.contacts : [];
      const nombrePorWaId = new Map<string, string>();
      for (const c of contactos) {
        if (esRegistro(c) && typeof c.wa_id === 'string') {
          const perfil = esRegistro(c.profile) ? c.profile : {};
          const nombre = textoDe(perfil.name);
          if (nombre) nombrePorWaId.set(c.wa_id, nombre);
        }
      }
      const mensajes = Array.isArray(value.messages) ? value.messages : [];
      for (const m of mensajes) {
        if (!esRegistro(m) || typeof m.from !== 'string') continue;
        let texto: string | undefined;
        if (esRegistro(m.text)) texto = textoDe(m.text.body);
        if (!texto && esRegistro(m.image)) texto = textoDe(m.image.caption);
        if (!texto && esRegistro(m.document)) texto = textoDe(m.document.caption);
        if (!texto) texto = `[Mensaje de tipo ${typeof m.type === 'string' ? m.type : 'desconocido'} recibido por WhatsApp]`;
        salida.push({
          idExternoUsuario: m.from,
          nombre: nombrePorWaId.get(m.from),
          texto,
          idExternoMensaje: textoDe(m.id),
        });
      }
    }
  }
  return salida;
}

/** Normaliza eventos de Messenger (Facebook) e Instagram Messaging. */
export function normalizarMessenger(payload: unknown): MensajeNormalizado[] {
  if (!esRegistro(payload)) return [];
  const salida: MensajeNormalizado[] = [];
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    if (!esRegistro(entry)) continue;
    const messaging = Array.isArray(entry.messaging) ? entry.messaging : [];
    for (const ev of messaging) {
      if (!esRegistro(ev) || !esRegistro(ev.sender)) continue;
      const remitente = textoDe(ev.sender.id);
      if (!remitente || !esRegistro(ev.message)) continue;
      if (ev.message.is_echo === true) continue; // eco de un mensaje propio
      const texto = textoDe(ev.message.text);
      if (!texto) continue;
      salida.push({
        idExternoUsuario: remitente,
        nombre: undefined,
        texto,
        idExternoMensaje: textoDe(ev.message.mid),
      });
    }
  }
  return salida;
}
