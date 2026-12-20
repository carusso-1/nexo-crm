/** Utilidades pequeñas y puras: identificadores, fechas y formato de moneda. */

export function nuevoId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const moneyMXN = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});

export function formatearMoneda(valor: number): string {
  return moneyMXN.format(valor);
}

export function formatearFecha(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '—';
  return fecha.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatearFechaHora(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '—';
  return (
    fecha.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }) +
    ' · ' +
    fecha.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
  );
}

/** Iniciales para avatares: "María Fernández López" → "MF" */
export function iniciales(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase())
    .join('');
}

export function ultimoMensajeText(conversacion: {
  mensajes: { texto: string }[];
}): string {
  const mensajes = conversacion.mensajes;
  return mensajes.length > 0 ? mensajes[mensajes.length - 1].texto : 'Sin mensajes';
}
