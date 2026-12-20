/**
 * Modelos de datos de Nexo CRM.
 *
 * Relaciones (por identificador, sin duplicar objetos completos):
 *   Contact 1 ── N Conversation   (Conversation.contactoId)
 *   Contact 1 ── N Opportunity    (Opportunity.contactoId)
 *   Conversation 1 ── N Message   (los mensajes viven dentro de la conversación)
 */

export const CANALES = [
  'WhatsApp',
  'Instagram',
  'Facebook',
  'Telegram',
  'Correo electrónico',
  'Página web',
] as const;
export type Channel = (typeof CANALES)[number];

/** Origen de un contacto: los canales simulados + dos orígenes manuales. */
export const ORIGENES_CONTACTO = [
  ...CANALES,
  'Sitio web',
  'Referido',
] as const;
export type ContactOrigin = (typeof ORIGENES_CONTACTO)[number];

export type ConversationStatus = 'abierta' | 'pendiente' | 'resuelta';
export const ESTADOS_CONVERSACION: { valor: ConversationStatus; etiqueta: string }[] = [
  { valor: 'abierta', etiqueta: 'Abierta' },
  { valor: 'pendiente', etiqueta: 'Pendiente' },
  { valor: 'resuelta', etiqueta: 'Resuelta' },
];

export type Priority = 'baja' | 'media' | 'alta';

/** 'contacto' = escribió el cliente (simulado). 'agente' = respuesta escrita por el usuario en esta pantalla. */
export type MessageSender = 'contacto' | 'agente';

export interface Message {
  id: string;
  remitente: MessageSender;
  texto: string;
  /** ISO 8601 */
  fechaHora: string;
}

export interface Contact {
  id: string;
  nombreCompleto: string;
  correo: string;
  telefono?: string;
  empresa: string;
  canalOrigen: ContactOrigin;
  etiquetas: string[];
  notas: string;
  /** ISO 8601 */
  fechaRegistro: string;
}

export interface Conversation {
  id: string;
  contactoId: string;
  canal: Channel;
  mensajes: Message[];
  /** ISO 8601 — se actualiza con cada mensaje y con el cambio de estado */
  fechaUltimoMensaje: string;
  prioridad: Priority;
  estado: ConversationStatus;
  etiquetas: string[];
}

export type OpportunityStage =
  | 'nuevo'
  | 'contactado'
  | 'negociacion'
  | 'ganado'
  | 'perdido';

export const ETAPAS_OPORTUNIDAD: { valor: OpportunityStage; etiqueta: string }[] = [
  { valor: 'nuevo', etiqueta: 'Nuevo prospecto' },
  { valor: 'contactado', etiqueta: 'Contactado' },
  { valor: 'negociacion', etiqueta: 'En negociación' },
  { valor: 'ganado', etiqueta: 'Ganado' },
  { valor: 'perdido', etiqueta: 'Perdido' },
];

export function etiquetaEtapa(etapa: OpportunityStage): string {
  return ETAPAS_OPORTUNIDAD.find((e) => e.valor === etapa)?.etiqueta ?? etapa;
}

export function esEtapaActiva(etapa: OpportunityStage): boolean {
  return etapa !== 'ganado' && etapa !== 'perdido';
}

export interface Opportunity {
  id: string;
  nombre: string;
  contactoId: string;
  /** Pesos mexicanos (MXN) */
  valorEstimado: number;
  etapa: OpportunityStage;
  notas: string;
  /** ISO 8601 */
  fechaCreacion: string;
}

/** Forma completa de los datos guardados. Es lo único que toca LocalStorage. */
export interface CRMDatabase {
  version: 1;
  contactos: Contact[];
  conversaciones: Conversation[];
  oportunidades: Opportunity[];
}
