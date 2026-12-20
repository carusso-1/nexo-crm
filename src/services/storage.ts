import { crearDatosDemo } from '../data/seed';
import type { CRMDatabase } from '../types/models';

/**
 * Servicio de almacenamiento (único lugar que conoce LocalStorage).
 *
 * Ventaja: mañana se puede sustituir esta implementación por una API/BD real
 * sin tocar la interfaz, porque los módulos solo usan `hooks/useCRMStore`.
 */

export const STORAGE_KEY = 'nexo-crm:v1';

export interface LoadResult {
  db: CRMDatabase;
  /** Advertencia para mostrar al usuario; null si todo salió bien. */
  advertencia: string | null;
}

function esBaseValida(valor: unknown): valor is CRMDatabase {
  if (typeof valor !== 'object' || valor === null) return false;
  const d = valor as Record<string, unknown>;
  return (
    d.version === 1 &&
    Array.isArray(d.contactos) &&
    Array.isArray(d.conversaciones) &&
    Array.isArray(d.oportunidades)
  );
}

/** Guarda en LocalStorage. Devuelve null si ok, o el mensaje de error si falla. */
export function guardarBase(db: CRMDatabase): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return null;
  } catch {
    return 'No se pudo guardar en el almacenamiento local del navegador (puede estar lleno o bloqueado). Tus cambios visibles podrían perderse al recargar.';
  }
}

/**
 * Carga la base:
 * - Si no existe: crea los datos de demostración (solo la primera vez).
 * - Si existe: la usa tal cual (NUNCA la reemplaza por la demo al recargar).
 * - Si está corrupta: guarda una copia de respaldo con marca de tiempo,
 *   carga la demo y avisa. No borra silenciosamente la información.
 */
export function cargarBase(): LoadResult {
  let crudo: string | null = null;
  try {
    crudo = localStorage.getItem(STORAGE_KEY);
  } catch {
    return {
      db: crearDatosDemo(),
      advertencia:
        'No se pudo leer el almacenamiento local del navegador. Se cargaron los datos de demostración solo en memoria.',
    };
  }

  if (!crudo) {
    const demo = crearDatosDemo();
    const error = guardarBase(demo);
    return { db: demo, advertencia: error };
  }

  try {
    const parsed: unknown = JSON.parse(crudo);
    if (!esBaseValida(parsed)) throw new Error('formato no reconocido');
    return { db: parsed, advertencia: null };
  } catch {
    try {
      localStorage.setItem(`${STORAGE_KEY}:corrupto-${Date.now()}`, crudo);
    } catch {
      /* si ni el respaldo se puede guardar, al menos avisamos abajo */
    }
    const demo = crearDatosDemo();
    const errorGuardar = guardarBase(demo);
    return {
      db: demo,
      advertencia:
        'Los datos guardados anteriormente no se pudieron leer (estaban dañados). Se guardó una copia de respaldo y se cargaron los datos de demostración.' +
        (errorGuardar ? ' ' + errorGuardar : ''),
    };
  }
}

/** Restablece la demo (útil para pruebas manuales). Sobreescribe lo guardado. */
export function restablecerDemo(): CRMDatabase {
  const demo = crearDatosDemo();
  guardarBase(demo);
  return demo;
}
