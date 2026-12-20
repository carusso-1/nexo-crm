import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Clientes Supabase SOLO para el servidor (funciones en Vercel).
 *
 * Prioridad de credenciales:
 * 1) SUPABASE_SERVICE_ROLE_KEY — salta RLS; SOLO vive en el servidor.
 * 2) SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY — clave pública (demo RLS).
 * URL: SUPABASE_URL o VITE_SUPABASE_URL.
 */
export function urlSupabase(): string | undefined {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || undefined;
}

export function claveAnon(): string | undefined {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    undefined
  );
}

export function clienteServidor(): SupabaseClient {
  const url = urlSupabase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || claveAnon();
  if (!url || !key) {
    throw new Error('Supabase no configurado en el servidor (revisa SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY o VITE_SUPABASE_*).');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Cliente anónimo (publishable) para lecturas del chatbot respetando RLS. */
export function clienteAnonimo(): SupabaseClient {
  const url = urlSupabase();
  const key = claveAnon();
  if (!url || !key) {
    throw new Error('Supabase no configurado en el servidor (revisa VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export function hayServiceRole(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && urlSupabase());
}
