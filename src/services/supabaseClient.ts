import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente de Supabase (solo frontend).
 *
 * Las variables vienen de `.env.local` en desarrollo:
 *   VITE_SUPABASE_URL        → URL del proyecto (https://xxxx.supabase.co)
 *   VITE_SUPABASE_ANON_KEY   → clave pública "publishable/anon" del proyecto
 *
 * La clave anon/publishable es PÚBLICA por diseño: quien la tenga puede usar
 * la API según las políticas RLS de la base. La clave secreta (service_role)
 * NUNCA va en el frontend.
 *
 * Si no hay variables configuradas, `supabase` es null y la app funciona
 * con el respaldo local (LocalStorage), como en la Fase 011 original.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const haySupabaseConfigurado = Boolean(url && clave);

export const supabase: SupabaseClient | null = haySupabaseConfigurado
  ? createClient(url as string, clave as string)
  : null;
