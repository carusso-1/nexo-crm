import { cabecera, secretoCoincide, sendJson, type ApiRequest, type ApiResponse } from './http.js';
import { clienteAnonimo } from './supabaseServer.js';

/**
 * Autorización dual para endpoints usados desde la UI:
 * 1) CRM_API_KEY (Bearer o X-Api-Key) — integraciones servidor-a-servidor.
 * 2) JWT de usuario de Supabase Auth — la propia app del CRM.
 * Devuelve true si continúa; si no, ya respondió 401.
 */
export async function autorizarUsuarioOApiKey(req: ApiRequest, res: ApiResponse): Promise<boolean> {
  const auth = cabecera(req, 'authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : undefined;
  const recibida = bearer || cabecera(req, 'x-api-key');

  if (secretoCoincide(recibida, process.env.CRM_API_KEY)) return true;

  if (bearer) {
    try {
      const { data } = await clienteAnonimo().auth.getUser(bearer);
      if (data.user) return true;
    } catch { /* sigue al 401 */ }
  }

  sendJson(res, 401, {
    error: {
      code: 'no_autorizado',
      message: 'Inicia sesión en el CRM o usa una CRM_API_KEY válida.',
    },
  });
  return false;
}

/** Obtiene el usuario autenticado (JWT) si la petición trae uno válido. */
export async function usuarioDesdeJwt(req: ApiRequest) {
  const auth = cabecera(req, 'authorization') || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : undefined;
  if (!token) return null;
  try {
    const { data } = await clienteAnonimo().auth.getUser(token);
    return data.user ?? null;
  } catch {
    return null;
  }
}
