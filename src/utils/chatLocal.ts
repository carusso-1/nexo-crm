import {
  esEtapaActiva,
  etiquetaEtapa,
  type CRMDatabase,
} from '../types/models';
import { formatearMoneda } from './helpers';

/**
 * Respuesta LOCAL del chatbot (sin servidor): misma regla de oro que en el
 * servidor — solo responde con datos que ya están en el CRM (memoria/BD).
 * Si el dato no existe, lo dice en vez de inventar.
 */
export function responderLocal(db: CRMDatabase, pregunta: string): { respuesta: string; fuentes: string[] } {
  const p = pregunta.toLowerCase();
  const fuentes = ['crm:datos-locales'];
  const abiertas = db.conversaciones.filter((c) => c.estado === 'abierta').length;
  const pendientes = db.conversaciones.filter((c) => c.estado === 'pendiente').length;
  const resueltas = db.conversaciones.filter((c) => c.estado === 'resuelta').length;
  const activas = db.oportunidades.filter((o) => esEtapaActiva(o.etapa));
  const valor = activas.reduce((s, o) => s + o.valorEstimado, 0);

  if (/abiertas|pendientes|resueltas/.test(p) && /conversacion/.test(p)) {
    return {
      respuesta: `En el CRM hay ${abiertas} conversaciones abiertas, ${pendientes} pendientes y ${resueltas} resueltas.`,
      fuentes,
    };
  }
  if (/valor|cuanto.*vale|monto/.test(p)) {
    return {
      respuesta: `El valor estimado de las oportunidades activas es ${formatearMoneda(valor)} (${activas.length} oportunidades).`,
      fuentes: [...fuentes, 'crm:oportunidades'],
    };
  }
  if (/contactos registrados|cuantos contactos|total.*contactos/.test(p)) {
    return { respuesta: `Hay ${db.contactos.length} contactos registrados en el CRM.`, fuentes };
  }

  const etapaMap: Record<string, string> = {
    negociacion: 'negociacion', negociación: 'negociacion',
    contactado: 'contactado', ganado: 'ganado', ganada: 'ganado',
    perdido: 'perdido', perdida: 'perdido', nuevo: 'nuevo', prospecto: 'nuevo', prospectos: 'nuevo',
  };
  const etapa = Object.keys(etapaMap).find((k) => p.includes(k));
  if (etapa) {
    const lista = db.oportunidades.filter((o) => o.etapa === etapaMap[etapa]);
    if (lista.length === 0) {
      return { respuesta: `No hay oportunidades en la etapa “${etiquetaEtapa(etapaMap[etapa] as never)}” en el CRM.`, fuentes: [...fuentes, 'crm:oportunidades'] };
    }
    return {
      respuesta: `Oportunidades en “${etiquetaEtapa(etapaMap[etapa] as never)}”:\n${lista.map((o) => {
        const c = db.contactos.find((x) => x.id === o.contactoId);
        return `- ${o.nombre}: ${formatearMoneda(o.valorEstimado)} (contacto: ${c?.nombreCompleto ?? 'sin contacto'})`;
      }).join('\n')}`,
      fuentes: [...fuentes, 'crm:oportunidades'],
    };
  }

  // Búsqueda de contactos por palabras de la pregunta
  const terminos = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
  const encontrados = db.contactos.filter((c) =>
    terminos.some((t) => `${c.nombreCompleto} ${c.empresa} ${c.correo}`.toLowerCase().includes(t)),
  );
  if (encontrados.length > 0) {
    return {
      respuesta: `Encontré estos contactos:\n${encontrados.slice(0, 8).map((c) => `- ${c.nombreCompleto} · ${c.empresa} · ${c.correo}${c.telefono ? ` · ${c.telefono}` : ''}`).join('\n')}`,
      fuentes: [...fuentes, 'crm:contactos'],
    };
  }

  if (/pipeline|resumen|estado|indicadores|general/.test(p)) {
    return {
      respuesta: `Resumen del CRM: ${db.contactos.length} contactos, ${abiertas} conversaciones abiertas, ${pendientes} pendientes, ${resueltas} resueltas, ${activas.length} oportunidades activas por ${formatearMoneda(valor)}.`,
      fuentes,
    };
  }

  return {
    respuesta: 'No lo tengo en el CRM. Puedo consultar contactos, conversaciones, oportunidades e indicadores; pregúntame por ejemplo: “¿Cuántas conversaciones abiertas hay?” o “¿Qué oportunidades están en negociación?”.',
    fuentes,
  };
}
