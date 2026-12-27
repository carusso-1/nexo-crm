import type { ReactNode } from 'react';
import type { ConversationStatus, Priority } from '../types/models';
import { iniciales } from '../utils/helpers';

export function Avatar({ nombre, tam = 'md' }: { nombre: string; tam?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`avatar avatar-${tam}`} aria-hidden="true">
      {iniciales(nombre)}
    </span>
  );
}

type Tono = 'azul' | 'verde' | 'ambar' | 'gris' | 'rojo' | 'turquesa';

export function Badge({ tono = 'gris', children }: { tono?: Tono; children: ReactNode }) {
  return <span className={`badge badge-${tono}`}>{children}</span>;
}

export function badgeEstado(estado: ConversationStatus): { tono: Tono; etiqueta: string } {
  if (estado === 'abierta') return { tono: 'turquesa', etiqueta: 'Abierta' };
  if (estado === 'pendiente') return { tono: 'ambar', etiqueta: 'Pendiente' };
  if (estado === 'pospuesta') return { tono: 'azul', etiqueta: 'Pospuesta' };
  return { tono: 'verde', etiqueta: 'Resuelta' };
}

export function badgePrioridad(prioridad: Priority): { tono: Tono; etiqueta: string } {
  if (prioridad === 'alta') return { tono: 'rojo', etiqueta: 'Alta' };
  if (prioridad === 'media') return { tono: 'ambar', etiqueta: 'Media' };
  return { tono: 'gris', etiqueta: 'Baja' };
}

export function Etiquetas({ etiquetas }: { etiquetas: string[] }) {
  if (etiquetas.length === 0) return null;
  return (
    <span className="tags">
      {etiquetas.map((e) => (
        <span key={e} className="tag">
          {e}
        </span>
      ))}
    </span>
  );
}

export function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="empty">
      <strong>{titulo}</strong>
      <p>{texto}</p>
    </div>
  );
}

export function Campo({
  etiqueta,
  error,
  children,
  obligatorio,
}: {
  etiqueta: string;
  error?: string;
  obligatorio?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">
        {etiqueta} {obligatorio && <span className="required">*</span>}
      </span>
      {children}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}
