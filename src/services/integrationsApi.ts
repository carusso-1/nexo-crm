/**
 * Cliente web para los endpoints del servidor (Vercel Functions).
 * En GitHub Pages o desarrollo sin servidor estas rutas no existen:
 * todas las funciones fallan en silencio y la UI usa el modo local.
 */

export interface EstadoIntegraciones {
  ok: boolean;
  canales: {
    whatsapp: boolean;
    facebook: boolean;
    instagram: boolean;
    telegram: boolean;
    paginaWeb: boolean;
    n8n: boolean;
    firmaMeta: boolean;
  };
  ia: { openrouter: boolean; openai: boolean; anthropic: boolean; meta: boolean };
  apiRest: boolean;
  mcp: boolean;
  supabase: boolean;
}

export async function verificarIntegracion(canal: string, tokenJwt: string): Promise<{ ok: boolean; detalle: string }> {
  const resp = await fetch('/api/integrations/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenJwt}`,
    },
    body: JSON.stringify({ canal }),
  });
  const datos = (await resp.json().catch(() => null)) as { ok?: boolean; detalle?: string; error?: string } | null;
  if (!resp.ok || !datos) throw new Error(datos?.error || `HTTP ${resp.status}`);
  return { ok: Boolean(datos.ok), detalle: datos.detalle ?? '' };
}

export async function obtenerEstadoIntegraciones(): Promise<EstadoIntegraciones> {
  const resp = await fetch('/api/integrations/status');
  if (!resp.ok) throw new Error(`Estado no disponible (${resp.status})`);
  return (await resp.json()) as EstadoIntegraciones;
}

export type ProveedorChat = 'auto' | 'openai' | 'anthropic' | 'meta';

export interface RespuestaChatRemota {
  respuesta: string;
  modo: string;
  fuentes: string[];
  proveedor: string | null;
  aviso?: string;
}

export async function preguntarChatRemoto(
  mensaje: string,
  proveedor: ProveedorChat,
): Promise<RespuestaChatRemota> {
  const resp = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mensaje, proveedor: proveedor === 'auto' ? undefined : proveedor }),
  });
  const datos = (await resp.json().catch(() => null)) as
    | (RespuestaChatRemota & { error?: string })
    | null;
  if (!resp.ok || !datos?.respuesta) {
    throw new Error(datos?.error || `Chat no disponible (${resp.status})`);
  }
  return datos;
}

/**
 * Intenta entregar en la plataforma externa la respuesta que el usuario
 * ya guardó en el CRM. Best-effort: si el canal no está configurado (o no
 * hay servidor), no interrumpe el flujo. Nunca lanza.
 */
export async function enviarAPlataforma(conversacionId: string, texto: string): Promise<void> {
  try {
    await fetch('/api/channels/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversacionId, texto }),
    });
  } catch {
    /* sin servidor (Pages/local): la respuesta queda solo en el CRM */
  }
}
