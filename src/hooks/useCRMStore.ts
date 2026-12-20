import { useCallback, useEffect, useRef, useState } from 'react';
import { cargarBase, guardarBase } from '../services/storage';
import { supabase } from '../services/supabaseClient';
import {
  actualizarContactoRemoto,
  actualizarConversacionRemota,
  actualizarOportunidadRemota,
  cambiarEtapaRemota,
  insertarContactoRemoto,
  insertarConversacionRemota,
  insertarMensajeRemoto,
  insertarOportunidadRemota,
  obtenerBaseRemota,
  sembrarSiVacio,
} from '../services/supabaseRepository';
import { enviarAPlataforma } from '../services/integrationsApi';
import type {
  Channel,
  Contact,
  Conversation,
  CRMDatabase,
  Message,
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

export type ModoDatos = 'supabase' | 'local';

/**
 * Estado global del CRM + persistencia.
 *
 * - Si hay Supabase configurado (.env.local), carga desde la nube
 *   (sembrando la demo solo si la base está vacía) y cada acción
 *   guarda en Supabase EN ORDEN mediante una cola interna.
 * - Si no hay Supabase o la conexión falla, funciona con LocalStorage
 *   como respaldo (comportamiento original de la Fase 011).
 *
 * Las acciones actualizan la pantalla al instante (optimista) y devuelven
 * null/error igual que antes, para no obligar a cambiar los módulos.
 */
export function useCRMStore() {
  const [db, setDb] = useState<CRMDatabase | null>(null);
  const [cargando, setCargando] = useState(true);
  const [modo, setModo] = useState<ModoDatos>('local');
  const [advertencia, setAdvertencia] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const timerToast = useRef<number | undefined>(undefined);
  const modoRef = useRef<ModoDatos>('local');
  const colaRef = useRef<Promise<void>>(Promise.resolve());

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

  /** Encola escrituras remotas en orden (una conversación debe existir antes que su mensaje). */
  const encolarRemoto = useCallback(
    (tarea: () => Promise<void>) => {
      colaRef.current = colaRef.current
        .then(tarea)
        .catch((err: unknown) => {
          const detalle = err instanceof Error ? err.message : String(err);
          setAdvertencia(
            `No se pudo guardar en Supabase (${detalle}). La pantalla puede mostrar cambios que no quedaron en la nube; revisa tu conexión e inténtalo de nuevo.`,
          );
          mostrarToast('error', 'No se pudo guardar el cambio en Supabase. Revisa la conexión.');
        });
    },
    [mostrarToast],
  );

  // ---------- Carga inicial ----------
  useEffect(() => {
    let cancelado = false;

    const activar = (datos: CRMDatabase, nuevoModo: ModoDatos, aviso: string | null) => {
      if (cancelado) return;
      modoRef.current = nuevoModo;
      setModo(nuevoModo);
      setDb(datos);
      setAdvertencia(aviso);
    };

    const cargarLocal = (avisoPrevio: string | null) => {
      const local = cargarBase();
      activar(local.db, 'local', [avisoPrevio, local.advertencia].filter(Boolean).join(' ') || null);
    };

    const iniciar = async () => {
      if (supabase) {
        try {
          let datos = await obtenerBaseRemota();
          if (datos.contactos.length === 0) {
            datos = await sembrarSiVacio();
          }
          activar(datos, 'supabase', null);
        } catch (err) {
          const detalle = err instanceof Error ? err.message : String(err);
          cargarLocal(
            `No se pudo conectar con Supabase (${detalle}). La app está usando el respaldo local (LocalStorage) de este navegador.`,
          );
        }
      } else {
        cargarLocal(null);
      }
      if (!cancelado) setCargando(false);
    };

    void iniciar();
    return () => {
      cancelado = true;
    };
  }, []);

  // Persistir en LocalStorage SOLO en modo local (en modo Supabase manda la nube).
  const primeraVez = useRef(true);
  useEffect(() => {
    if (cargando || !db || modo !== 'local') return;
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    const error = guardarBase(db);
    setAdvertencia((prev) => error ?? (prev && prev.startsWith('No se pudo conectar') ? prev : null));
  }, [db, modo, cargando]);

  // ---------- Contactos ----------
  const correoDuplicado = useCallback(
    (correo: string, excluirId?: string) => {
      const buscado = correo.trim().toLowerCase();
      if (!buscado) return false;
      return (db?.contactos ?? []).some(
        (c) => c.id !== excluirId && c.correo.trim().toLowerCase() === buscado,
      );
    },
    [db],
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
      setDb((prev) => (prev ? { ...prev, contactos: [contacto, ...prev.contactos] } : prev));
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => insertarContactoRemoto(contacto));
      }
      notificar(null, `Contacto "${contacto.nombreCompleto}" registrado correctamente.`);
      return null;
    },
    [correoDuplicado, notificar, encolarRemoto],
  );

  const actualizarContacto = useCallback(
    (id: string, datos: NuevoContacto): string | null => {
      if (correoDuplicado(datos.correo, id)) {
        const msg = `Ya existe otro contacto con el correo ${datos.correo}.`;
        notificar(msg, '');
        return msg;
      }
      setDb((prev) =>
        prev
          ? {
              ...prev,
              contactos: prev.contactos.map((c) =>
                c.id === id
                  ? { ...c, ...datos, correo: datos.correo.trim(), telefono: datos.telefono?.trim() || undefined }
                  : c,
              ),
            }
          : prev,
      );
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => actualizarContactoRemoto(id, datos));
      }
      notificar(null, 'Contacto actualizado correctamente.');
      return null;
    },
    [correoDuplicado, notificar, encolarRemoto],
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
      setDb((prev) => (prev ? { ...prev, conversaciones: [conversacion, ...prev.conversaciones] } : prev));
      if (modoRef.current === 'supabase') {
        const copia = conversacion;
        encolarRemoto(() => insertarConversacionRemota(copia));
      }
      notificar(null, 'Conversación simulada creada correctamente.');
      return conversacion;
    },
    [notificar, encolarRemoto],
  );

  const agregarMensaje = useCallback(
    (conversacionId: string, texto: string): boolean => {
      const limpio = texto.trim();
      if (!limpio) return false;
      const ahora = new Date().toISOString();
      const mensaje: Message = {
        id: nuevoId(),
        remitente: 'agente',
        texto: limpio,
        fechaHora: ahora,
      };
      setDb((prev) =>
        prev
          ? {
              ...prev,
              conversaciones: prev.conversaciones.map((cv) =>
                cv.id === conversacionId
                  ? { ...cv, fechaUltimoMensaje: ahora, mensajes: [...cv.mensajes, mensaje] }
                  : cv,
              ),
            }
          : prev,
      );
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => insertarMensajeRemoto(conversacionId, mensaje));
        // Intento de entrega en la plataforma real del canal (best-effort;
        // si el canal no está configurado en el servidor, no pasa nada).
        encolarRemoto(() => enviarAPlataforma(conversacionId, mensaje.texto));
      }
      notificar(null, 'Respuesta simulada guardada en la conversación.');
      return true;
    },
    [notificar, encolarRemoto],
  );

  const actualizarConversacion = useCallback(
    (
      conversacionId: string,
      cambios: Partial<Pick<Conversation, 'estado' | 'prioridad'>>,
    ) => {
      setDb((prev) =>
        prev
          ? {
              ...prev,
              conversaciones: prev.conversaciones.map((cv) =>
                cv.id === conversacionId ? { ...cv, ...cambios } : cv,
              ),
            }
          : prev,
      );
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => actualizarConversacionRemota(conversacionId, cambios));
      }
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
    [notificar, encolarRemoto],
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
      setDb((prev) => (prev ? { ...prev, oportunidades: [oportunidad, ...prev.oportunidades] } : prev));
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => insertarOportunidadRemota(oportunidad));
      }
      notificar(null, `Oportunidad "${oportunidad.nombre}" creada correctamente.`);
      return null;
    },
    [notificar, encolarRemoto],
  );

  const actualizarOportunidad = useCallback(
    (id: string, datos: NuevaOportunidad): string | null => {
      if (!datos.contactoId) {
        const msg = 'Selecciona un contacto para la oportunidad.';
        notificar(msg, '');
        return msg;
      }
      setDb((prev) =>
        prev
          ? {
              ...prev,
              oportunidades: prev.oportunidades.map((o) => (o.id === id ? { ...o, ...datos } : o)),
            }
          : prev,
      );
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => actualizarOportunidadRemota(id, datos));
      }
      notificar(null, 'Oportunidad actualizada correctamente.');
      return null;
    },
    [notificar, encolarRemoto],
  );

  const cambiarEtapaOportunidad = useCallback(
    (id: string, etapa: OpportunityStage) => {
      setDb((prev) =>
        prev
          ? {
              ...prev,
              oportunidades: prev.oportunidades.map((o) => (o.id === id ? { ...o, etapa } : o)),
            }
          : prev,
      );
      if (modoRef.current === 'supabase') {
        encolarRemoto(() => cambiarEtapaRemota(id, etapa));
      }
      notificar(null, 'Etapa de la oportunidad actualizada.');
    },
    [notificar, encolarRemoto],
  );

  return {
    db,
    cargando,
    modo,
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
