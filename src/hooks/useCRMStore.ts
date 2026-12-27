import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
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
  sembrarExtrasSiVacio,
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
  empresaId?: string;
  canalOrigen: Contact['canalOrigen'];
  etiquetas: string[];
  notas: string;
  responsable?: string;
  camposPersonalizados?: Record<string, string>;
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
  probabilidad?: number;
  moneda?: string;
  fechaCierre?: string;
  responsable?: string;
  producto?: string;
  motivoPerdida?: string;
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
  const [usuario, setUsuario] = useState<User | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [requiereAuth, setRequiereAuth] = useState(false);
  const timerToast = useRef<number | undefined>(undefined);
  const modoRef = useRef<ModoDatos>('local');
  const colaRef = useRef<Promise<void>>(Promise.resolve());
  const usuarioRef = useRef<User | null>(null);
  const workspaceRef = useRef<string | null>(null);
  const inicializandoPara = useRef<string>('');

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

  // ---------- Carga inicial (auth + workspace en modo Supabase) ----------
  useEffect(() => {
    let cancelado = false;

    const activar = (datos: CRMDatabase, nuevoModo: ModoDatos, aviso: string | null, ws?: string | null) => {
      if (cancelado) return;
      modoRef.current = nuevoModo;
      setModo(nuevoModo);
      setDb(datos);
      setAdvertencia(aviso);
      workspaceRef.current = ws ?? null;
      setWorkspaceId(ws ?? null);
    };

    const cargarLocal = (avisoPrevio: string | null) => {
      const local = cargarBase();
      activar(local.db, 'local', [avisoPrevio, local.advertencia].filter(Boolean).join(' ') || null);
    };

    const prepararWorkspace = async (user: User): Promise<string> => {
      if (!supabase) throw new Error('Supabase no configurado.');
      await supabase.from('profiles').upsert({
        id: user.id,
        email: user.email ?? '',
        nombre: String(user.user_metadata?.nombre ?? ''),
      }, { onConflict: 'id' });

      const { data: membresia } = await supabase.from('workspace_members')
        .select('workspace_id').eq('user_id', user.id)
        .order('fecha_creacion', { ascending: true }).limit(1).maybeSingle();
      if (membresia) return (membresia as { workspace_id: string }).workspace_id;

      const empresa = String(user.user_metadata?.empresa || 'Comercial Nova México');
      const { data: wsId, error } = await supabase.rpc('crear_mi_workspace', {
        nombre_ws: empresa, empresa_ws: empresa,
      });
      if (error || !wsId) {
        // Fallback: inserción directa clásica (workspace + membresía)
        const { data: ws, error: errorWs } = await supabase.from('workspaces').insert({
          nombre: empresa, empresa, created_by: user.id,
        }).select('id').single();
        if (errorWs || !ws) throw new Error(errorWs?.message || error?.message || 'No se pudo crear el workspace.');
        const workspaceIdNuevo = (ws as { id: string }).id;
        await supabase.from('workspace_members').insert({
          workspace_id: workspaceIdNuevo, user_id: user.id, rol: 'propietario',
        });
        return workspaceIdNuevo;
      }
      return wsId as string;
    };

    const activarRemoto = async (user: User) => {
      const ws = await prepararWorkspace(user);
      const datos = await sembrarSiVacio(ws);
      try {
        await sembrarExtrasSiVacio(ws);
      } catch { /* los extras son best-effort */ }
      activar(datos, 'supabase', null, ws);
    };

    if (!supabase) {
      cargarLocal(null);
      setCargando(false);
      return;
    }

    const { data: suscripcion } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      if (cancelado) return;
      const user = sesion?.user ?? null;
      usuarioRef.current = user;
      setUsuario(user);
      if (!user) {
        inicializandoPara.current = '';
        workspaceRef.current = null;
        setWorkspaceId(null);
        setDb(null);
        setRequiereAuth(true);
        setCargando(false);
        return;
      }
      if (inicializandoPara.current === user.id) return;
      inicializandoPara.current = user.id;
      setRequiereAuth(false);
      setCargando(true);
      void (async () => {
        try {
          await activarRemoto(user);
        } catch (err) {
          const detalle = err instanceof Error ? err.message : String(err);
          if (!cancelado) {
            cargarLocal(`No se pudo cargar tu workspace en Supabase (${detalle}). Se muestra el respaldo local de este navegador.`);
          }
        }
        if (!cancelado) setCargando(false);
      })();
    });

    return () => {
      cancelado = true;
      suscripcion.subscription.unsubscribe();
    };
  }, []);

  const recargarRemota = useCallback(async () => {
    if (!supabase || modoRef.current !== 'supabase' || !workspaceRef.current) return;
    try {
      const datos = await obtenerBaseRemota(workspaceRef.current);
      setDb(datos);
    } catch {
      /* best-effort: la siguiente acción/realtime revalidará */
    }
  }, []);

  // Realtime: cambios en mensajes/conversaciones/contactos/oportunidades
  useEffect(() => {
    if (!supabase || modo !== 'supabase' || !workspaceId) return;
    let temporizador: number | undefined;
    const canal = supabase.channel(`nexo-ws-${workspaceId}`);
    for (const tabla of ['mensajes', 'conversaciones', 'contactos', 'oportunidades'] as const) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, () => {
        window.clearTimeout(temporizador);
        temporizador = window.setTimeout(() => void recargarRemota(), 700);
      });
    }
    canal.subscribe();
    return () => {
      window.clearTimeout(temporizador);
      void supabase?.removeChannel(canal);
    };
  }, [modo, workspaceId, recargarRemota]);

  // ---------- Autenticación ----------
  const iniciarSesion = useCallback(async (correo: string, contrasena: string): Promise<string | null> => {
    if (!supabase) return 'Supabase no está configurado en esta copia de la app.';
    const { error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: contrasena });
    if (!error) return null;
    return error.message === 'Invalid login credentials'
      ? 'Correo o contraseña incorrectos.'
      : error.message;
  }, []);

  const registrarse = useCallback(async (datos: {
    nombre: string; empresa: string; correo: string; contrasena: string;
  }): Promise<string | null> => {
    if (!supabase) return 'Supabase no está configurado en esta copia de la app.';
    const { data, error } = await supabase.auth.signUp({
      email: datos.correo.trim(),
      password: datos.contrasena,
      options: { data: { nombre: datos.nombre.trim(), empresa: datos.empresa.trim() } },
    });
    if (error) return error.message;
    if (!data.session) {
      return 'Cuenta creada. Revisa tu correo y confirma la cuenta para poder entrar.';
    }
    return null;
  }, []);

  const cerrarSesion = useCallback(async () => {
    if (supabase) await supabase.auth.signOut();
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
        encolarRemoto(() => insertarContactoRemoto(contacto, workspaceRef.current ?? undefined));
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
        encolarRemoto(() => insertarConversacionRemota(copia, workspaceRef.current ?? undefined));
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
      cambios: Partial<Pick<Conversation, 'estado' | 'prioridad' | 'modoControl' | 'categoria' | 'resumenIa' | 'agenteResponsable' | 'etiquetas'>>,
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
      } else if (cambios.modoControl) {
        notificar(null, `Modo de control actualizado a «${cambios.modoControl}».`);
      } else if (cambios.categoria || cambios.resumenIa) {
        notificar(null, 'Clasificación guardada en la conversación.');
      } else if (cambios.etiquetas) {
        notificar(null, 'Etiquetas actualizadas.');
      }
    },
    [notificar, encolarRemoto],
  );

  const registrarHistorialEtapa = useCallback(
    (oportunidadId: string, anterior: string, nueva: string) => {
      if (!supabase || modoRef.current !== 'supabase' || !workspaceRef.current || !anterior || anterior === nueva) return;
      const ws = workspaceRef.current;
      const autor = usuarioRef.current?.id ?? null;
      encolarRemoto(async () => {
        try {
          await supabase!.from('deal_histories').insert({
            workspace_id: ws, oportunidad_id: oportunidadId,
            etapa_anterior: anterior, etapa_nueva: nueva, autor,
          });
        } catch { /* best-effort */ }
      });
    },
    [encolarRemoto],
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
        encolarRemoto(() => insertarOportunidadRemota(oportunidad, workspaceRef.current ?? undefined));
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
      const anterior = db?.oportunidades.find((o) => o.id === id)?.etapa ?? '';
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
        registrarHistorialEtapa(id, anterior, datos.etapa);
      }
      notificar(null, 'Oportunidad actualizada correctamente.');
      return null;
    },
    [notificar, encolarRemoto, db, registrarHistorialEtapa],
  );

  const cambiarEtapaOportunidad = useCallback(
    (id: string, etapa: OpportunityStage) => {
      const anterior = db?.oportunidades.find((o) => o.id === id)?.etapa ?? '';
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
        registrarHistorialEtapa(id, anterior, etapa);
      }
      notificar(null, 'Etapa de la oportunidad actualizada.');
    },
    [notificar, encolarRemoto, db, registrarHistorialEtapa],
  );

  return {
    db,
    cargando,
    modo,
    usuario,
    workspaceId,
    requiereAuth,
    iniciarSesion,
    registrarse,
    cerrarSesion,
    recargarRemota,
    notificarOperacion: (tipo: Toast['tipo'], texto: string) => mostrarToast(tipo, texto),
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
