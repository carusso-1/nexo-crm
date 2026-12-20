import { useCallback, useEffect, useRef, useState } from 'react';
import { cargarBase, guardarBase } from '../services/storage';
import type {
  Channel,
  Contact,
  Conversation,
  CRMDatabase,
  Opportunity,
  OpportunityStage,
  Priority,
} from '../types/models';
import { nuevoId } from '../utils/helpers';

export interface Toast {
  tipo: 'exito' | 'error';
  texto: string;
}

export interface NuevoContacto {
  nombreCompleto: string;
  correo: string;
  telefono?: string;
  empresa: string;
  canalOrigen: Contact['canalOrigen'];
  etiquetas: string[];
  notas: string;
}

export interface NuevaConversacion {
  contactoId: string;
  canal: Channel;
  prioridad: Priority;
  mensajeInicial?: string;
}

export interface NuevaOportunidad {
  nombre: string;
  contactoId: string;
  valorEstimado: number;
  etapa: OpportunityStage;
  notas: string;
}

/**
 * Estado global del CRM + persistencia.
 * Cada acción devuelve `null` si salió bien, o un mensaje de error para mostrar.
 * También publica un toast para que la UI dé retroalimentación consistente.
 */
export function useCRMStore() {
  const [inicial] = useState(() => cargarBase());
  const [db, setDb] = useState<CRMDatabase>(inicial.db);
  const [advertencia, setAdvertencia] = useState<string | null>(inicial.advertencia);
  const [toast, setToast] = useState<Toast | null>(null);
  const timerToast = useRef<number | undefined>(undefined);

  // Persistir cada cambio (salvo el primer render, cuando ya viene de storage).
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    const error = guardarBase(db);
    setAdvertencia(error);
  }, [db]);

  const mostrarToast = useCallback((tipo: Toast['tipo'], texto: string) => {
    setToast({ tipo, texto });
    window.clearTimeout(timerToast.current);
    timerToast.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const notificar = useCallback(
    (error: string | null, exito: string) => {
      if (error) mostrarToast('error', error);
      else mostrarToast('exito', exito);
    },
    [mostrarToast],
  );

  // ---------- Contactos ----------
  const correoDuplicado = useCallback(
    (correo: string, excluirId?: string) => {
      const buscado = correo.trim().toLowerCase();
      if (!buscado) return false;
      return db.contactos.some(
        (c) => c.id !== excluirId && c.correo.trim().toLowerCase() === buscado,
      );
    },
    [db.contactos],
  );

  const crearContacto = useCallback(
    (datos: NuevoContacto): string | null => {
      if (correoDuplicado(datos.correo)) {
        const msg = `Ya existe un contacto con el correo ${datos.correo}.`;
        notificar(msg, '');
        return msg;
      }
      const contacto: Contact = {
        id: nuevoId(),
        ...datos,
        correo: datos.correo.trim(),
        telefono: datos.telefono?.trim() || undefined,
        fechaRegistro: new Date().toISOString(),
      };
      setDb((prev) => ({ ...prev, contactos: [contacto, ...prev.contactos] }));
      notificar(null, `Contacto "${contacto.nombreCompleto}" registrado correctamente.`);
      return null;
    },
    [correoDuplicado, notificar],
  );

  const actualizarContacto = useCallback(
    (id: string, datos: NuevoContacto): string | null => {
      if (correoDuplicado(datos.correo, id)) {
        const msg = `Ya existe otro contacto con el correo ${datos.correo}.`;
        notificar(msg, '');
        return msg;
      }
      setDb((prev) => ({
        ...prev,
        contactos: prev.contactos.map((c) =>
          c.id === id
            ? { ...c, ...datos, correo: datos.correo.trim(), telefono: datos.telefono?.trim() || undefined }
            : c,
        ),
      }));
      notificar(null, 'Contacto actualizado correctamente.');
      return null;
    },
    [correoDuplicado, notificar],
  );

  // ---------- Conversaciones ----------
  const crearConversacion = useCallback(
    (datos: NuevaConversacion): Conversation | null => {
      if (!datos.contactoId) {
        notificar('Selecciona un contacto para la nueva conversación.', '');
        return null;
      }
      const ahora = new Date().toISOString();
      const texto = datos.mensajeInicial?.trim();
      const conversacion: Conversation = {
        id: nuevoId(),
        contactoId: datos.contactoId,
        canal: datos.canal,
        prioridad: datos.prioridad,
        estado: 'abierta',
        etiquetas: [],
        fechaUltimoMensaje: ahora,
        mensajes: texto
          ? [{ id: nuevoId(), remitente: 'contacto', texto, fechaHora: ahora }]
          : [],
      };
      setDb((prev) => ({
        ...prev,
        conversaciones: [conversacion, ...prev.conversaciones],
      }));
      notificar(null, 'Conversación simulada creada correctamente.');
      return conversacion;
    },
    [notificar],
  );

  const agregarMensaje = useCallback(
    (conversacionId: string, texto: string): boolean => {
      const limpio = texto.trim();
      if (!limpio) return false;
      const ahora = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        conversaciones: prev.conversaciones.map((cv) =>
          cv.id === conversacionId
            ? {
                ...cv,
                fechaUltimoMensaje: ahora,
                mensajes: [
                  ...cv.mensajes,
                  { id: nuevoId(), remitente: 'agente' as const, texto: limpio, fechaHora: ahora },
                ],
              }
            : cv,
        ),
      }));
      notificar(null, 'Respuesta simulada guardada en la conversación.');
      return true;
    },
    [notificar],
  );

  const actualizarConversacion = useCallback(
    (
      conversacionId: string,
      cambios: Partial<Pick<Conversation, 'estado' | 'prioridad'>>,
    ) => {
      setDb((prev) => ({
        ...prev,
        conversaciones: prev.conversaciones.map((cv) =>
          cv.id === conversacionId ? { ...cv, ...cambios } : cv,
        ),
      }));
      if (cambios.estado) {
        const etiqueta =
          cambios.estado === 'resuelta'
            ? 'Conversación marcada como resuelta.'
            : cambios.estado === 'pendiente'
              ? 'Conversación marcada como pendiente.'
              : 'Conversación reabierta.';
        notificar(null, etiqueta);
      } else if (cambios.prioridad) {
        notificar(null, `Prioridad actualizada a ${cambios.prioridad}.`);
      }
    },
    [notificar],
  );

  // ---------- Oportunidades ----------
  const crearOportunidad = useCallback(
    (datos: NuevaOportunidad): string | null => {
      if (!datos.contactoId) {
        const msg = 'Selecciona un contacto para la oportunidad.';
        notificar(msg, '');
        return msg;
      }
      const oportunidad: Opportunity = {
        id: nuevoId(),
        ...datos,
        fechaCreacion: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        oportunidades: [oportunidad, ...prev.oportunidades],
      }));
      notificar(null, `Oportunidad "${oportunidad.nombre}" creada correctamente.`);
      return null;
    },
    [notificar],
  );

  const actualizarOportunidad = useCallback(
    (id: string, datos: NuevaOportunidad): string | null => {
      if (!datos.contactoId) {
        const msg = 'Selecciona un contacto para la oportunidad.';
        notificar(msg, '');
        return msg;
      }
      setDb((prev) => ({
        ...prev,
        oportunidades: prev.oportunidades.map((o) =>
          o.id === id ? { ...o, ...datos } : o,
        ),
      }));
      notificar(null, 'Oportunidad actualizada correctamente.');
      return null;
    },
    [notificar],
  );

  const cambiarEtapaOportunidad = useCallback(
    (id: string, etapa: OpportunityStage) => {
      setDb((prev) => ({
        ...prev,
        oportunidades: prev.oportunidades.map((o) =>
          o.id === id ? { ...o, etapa } : o,
        ),
      }));
      notificar(null, 'Etapa de la oportunidad actualizada.');
    },
    [notificar],
  );

  return {
    db,
    advertencia,
    toast,
    cerrarToast: () => setToast(null),
    correoDuplicado,
    crearContacto,
    actualizarContacto,
    crearConversacion,
    agregarMensaje,
    actualizarConversacion,
    crearOportunidad,
    actualizarOportunidad,
    cambiarEtapaOportunidad,
  };
}
