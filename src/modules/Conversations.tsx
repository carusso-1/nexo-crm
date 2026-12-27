import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { Avatar, Badge, Campo, Etiquetas, Vacio, badgeEstado, badgePrioridad } from '../components/ui';
import {
  CANALES,
  ESTADOS_CONVERSACION,
  MODOS_CONTROL,
  type Channel,
  type ConversationStatus,
  type CRMDatabase,
  type ModoControl,
  type Priority,
} from '../types/models';
import { formatearFecha, formatearFechaHora, ultimoMensajeText } from '../utils/helpers';
import type { NuevaConversacion } from '../hooks/useCRMStore';

interface Props {
  db: CRMDatabase;
  focusConversacionId: string | null;
  onAgregarMensaje: (conversacionId: string, texto: string) => boolean;
  onActualizarConversacion: (
    id: string,
    cambios: Partial<Pick<import('../types/models').Conversation, 'estado' | 'prioridad' | 'modoControl' | 'categoria' | 'resumenIa' | 'agenteResponsable' | 'etiquetas'>>,
  ) => void;
  onClasificar?: (conversacionId: string, mensaje: string) => Promise<{ categoria: string; resumen: string; fuente: string } | null>;
  onSugerirBorrador?: (conversacionId: string, pregunta: string) => Promise<string | null>;
  onAgregarNota?: (conversacionId: string, contenido: string) => Promise<boolean>;
  onCrearConversacion: (datos: NuevaConversacion) => import('../types/models').Conversation | null;
  onVerContacto: (contactoId: string) => void;
}

export function Conversations({
  db,
  focusConversacionId,
  onAgregarMensaje,
  onActualizarConversacion,
  onCrearConversacion,
  onVerContacto,
  onClasificar,
  onSugerirBorrador,
  onAgregarNota,
}: Props) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [filtroCanal, setFiltroCanal] = useState<string>('todos');
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null);
  const [borrador, setBorrador] = useState('');
  const [mostrarNueva, setMostrarNueva] = useState(false);
  const [clasificando, setClasificando] = useState(false);
  const [notaTexto, setNotaTexto] = useState('');
  const [borradorIA, setBorradorIA] = useState<string | null>(null);
  const [generandoBorrador, setGenerandoBorrador] = useState(false);
  const finChatRef = useRef<HTMLDivElement | null>(null);

  const contactoDe = (id: string) => db.contactos.find((c) => c.id === id);

  const filtradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return [...db.conversaciones]
      .sort((a, b) => b.fechaUltimoMensaje.localeCompare(a.fechaUltimoMensaje))
      .filter((cv) => {
        if (filtroEstado !== 'todos' && cv.estado !== filtroEstado) return false;
        if (filtroCanal !== 'todos' && cv.canal !== filtroCanal) return false;
        if (!texto) return true;
        const contacto = contactoDe(cv.contactoId);
        return (
          contacto?.nombreCompleto.toLowerCase().includes(texto) ||
          contacto?.empresa.toLowerCase().includes(texto) ||
          cv.mensajes.some((m) => m.texto.toLowerCase().includes(texto))
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.conversaciones, db.contactos, busqueda, filtroEstado, filtroCanal]);

  // Selección inicial / cuando llega un focus desde Dashboard o Contactos.
  useEffect(() => {
    if (focusConversacionId && db.conversaciones.some((c) => c.id === focusConversacionId)) {
      setSeleccionadaId(focusConversacionId);
    }
  }, [focusConversacionId, db.conversaciones]);

  useEffect(() => {
    if (!seleccionadaId && filtradas.length > 0) setSeleccionadaId(filtradas[0].id);
    if (seleccionadaId && !filtradas.some((c) => c.id === seleccionadaId) && filtradas.length > 0) {
      // No forzamos cambio si la selección existe en la base aunque esté filtrada fuera;
      // solo corregimos cuando ya no existe.
      if (!db.conversaciones.some((c) => c.id === seleccionadaId)) setSeleccionadaId(filtradas[0].id);
    }
  }, [filtradas, seleccionadaId, db.conversaciones]);

  const seleccionada = db.conversaciones.find((c) => c.id === seleccionadaId) ?? null;
  const contactoSel = seleccionada ? contactoDe(seleccionada.contactoId) : undefined;

  // Mantener visible el último mensaje.
  useEffect(() => {
    finChatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [seleccionada?.mensajes.length, seleccionadaId]);

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!seleccionada) return;
    if (onAgregarMensaje(seleccionada.id, borrador)) setBorrador('');
  };

  const ejecutarClasificacion = async () => {
    if (!seleccionada || !onClasificar) return;
    const ultimo = [...seleccionada.mensajes].reverse().find((m) => m.remitente === 'contacto');
    if (!ultimo) return;
    setClasificando(true);
    try {
      const resultado = await onClasificar(seleccionada.id, ultimo.texto);
      if (resultado) {
        onActualizarConversacion(seleccionada.id, {
          categoria: resultado.categoria,
          resumenIa: resultado.resumen,
        });
      }
    } finally {
      setClasificando(false);
    }
  };

  const generarBorrador = async () => {
    if (!seleccionada || !onSugerirBorrador) return;
    setGenerandoBorrador(true);
    try {
      const texto = await onSugerirBorrador(
        seleccionada.id,
        'Redacta una respuesta breve y amable para el último mensaje del cliente, usando solo el contexto de esta conversación.',
      );
      if (texto) setBorradorIA(texto);
    } finally {
      setGenerandoBorrador(false);
    }
  };

  const guardarNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seleccionada || !onAgregarNota || !notaTexto.trim()) return;
    if (await onAgregarNota(seleccionada.id, notaTexto.trim())) setNotaTexto('');
  };

  // Formulario de conversación nueva
  const [nuevaContactoId, setNuevaContactoId] = useState('');
  const [nuevaCanal, setNuevaCanal] = useState<Channel>('WhatsApp');
  const [nuevaPrioridad, setNuevaPrioridad] = useState<Priority>('media');
  const [nuevoMensaje, setNuevoMensaje] = useState('');
  const [errorNueva, setErrorNueva] = useState('');

  const crearNueva = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaContactoId) {
      setErrorNueva('Selecciona un contacto existente (este módulo no crea contactos).');
      return;
    }
    const creada = onCrearConversacion({
      contactoId: nuevaContactoId,
      canal: nuevaCanal,
      prioridad: nuevaPrioridad,
      mensajeInicial: nuevoMensaje,
    });
    if (creada) {
      setMostrarNueva(false);
      setNuevoMensaje('');
      setErrorNueva('');
      setSeleccionadaId(creada.id);
      setFiltroEstado('todos');
      setFiltroCanal('todos');
      setBusqueda('');
    }
  };

  const estadoSel = seleccionada ? badgeEstado(seleccionada.estado) : null;

  return (
    <div className="module">
      <div className="simulated-note" role="note">
        <strong>Canales reales solo si están configurados.</strong> Cuando un canal
        (WhatsApp, Instagram, Facebook, Telegram o Página web) tiene credenciales en el
        servidor (sección <strong>Integraciones</strong>), sus mensajes entran y salen por aquí.
        Mientras no se configure, recuerda que las respuestas pueden quedar solo simuladas
        dentro del CRM.
      </div>

      <div className="module-toolbar">
        <div className="toolbar-search toolbar-search-3">
          <input
            className="input"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por contacto, empresa o mensaje…"
            aria-label="Buscar conversaciones"
          />
          <select className="input" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} aria-label="Filtrar por estado">
            <option value="todos">Todos los estados</option>
            {ESTADOS_CONVERSACION.map((e) => (
              <option key={e.valor} value={e.valor}>{e.etiqueta}</option>
            ))}
          </select>
          <select className="input" value={filtroCanal} onChange={(e) => setFiltroCanal(e.target.value)} aria-label="Filtrar por canal">
            <option value="todos">Todos los canales</option>
            {CANALES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setMostrarNueva(true)}>
          + Nueva conversación
        </button>
      </div>

      <div className="inbox-grid">
        {/* Lista */}
        <section className="panel inbox-list" aria-label="Lista de conversaciones">
          <div className="row-actions" style={{ padding: '6px 6px 10px' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBusqueda('')}>Todas sin re-leer</button>
            <span className="muted small">{filtradas.length} conversaciones</span>
          </div>
          {filtradas.length === 0 ? (
            <Vacio titulo="Sin conversaciones con esos filtros" texto="Cambia la búsqueda o registra una conversación nueva." />
          ) : (
            <ul className="conv-list">
              {filtradas.map((cv) => {
                const contacto = contactoDe(cv.contactoId);
                const est = badgeEstado(cv.estado);
                const pri = badgePrioridad(cv.prioridad);
                return (
                  <li key={cv.id}>
                    <button
                      type="button"
                      className={`conv-item${cv.id === seleccionadaId ? ' conv-item-active' : ''}`}
                      onClick={() => setSeleccionadaId(cv.id)}
                      aria-current={cv.id === seleccionadaId}
                    >
                      <Avatar nombre={contacto?.nombreCompleto ?? '?'} />
                      <span className="conv-main">
                        <span className="conv-top">
                          <strong>{contacto?.nombreCompleto ?? 'Sin contacto'}</strong>
                          <span className="muted small">{formatearFechaHora(cv.fechaUltimoMensaje)}</span>
                        </span>
                        <span className="conv-snippet">{ultimoMensajeText(cv)}</span>
                        <span className="conv-badges">
                          <Badge tono="azul">{cv.canal}</Badge>
                          <Badge tono={est.tono}>{est.etiqueta}</Badge>
                          <Badge tono={pri.tono}>Prioridad {pri.etiqueta.toLowerCase()}</Badge>
                          {cv.categoria && <Badge tono="turquesa">{cv.categoria}</Badge>}
                          {cv.modoControl === 'humano' && <Badge tono="ambar">Humano</Badge>}
                          {cv.modoControl === 'autonomo' && <Badge tono="verde">Autónomo IA</Badge>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Historial + respuesta */}
        <section className="panel inbox-chat" aria-label="Historial de mensajes">
          {!seleccionada ? (
            <Vacio titulo="Ninguna conversación seleccionada" texto="Elige una conversación de la lista para ver su historial." />
          ) : (
            <>
              <header className="chat-header">
                <div>
                  <h2>{contactoSel?.nombreCompleto ?? 'Contacto'}</h2>
                  <p className="muted small">
                    <Badge tono="azul">{seleccionada.canal}</Badge>{' '}
                    {estadoSel && <Badge tono={estadoSel.tono}>{estadoSel.etiqueta}</Badge>}{' '}
                    {seleccionada.categoria && <Badge tono="turquesa">{seleccionada.categoria}</Badge>}{' '}
                    Último mensaje: {formatearFechaHora(seleccionada.fechaUltimoMensaje)}
                  </p>
                  <div className="row-actions" style={{ marginTop: 8 }}>
                    <label className="small muted">
                      Modo de control{' '}
                      <select
                        className="input input-sm"
                        value={seleccionada.modoControl ?? 'copiloto'}
                        onChange={(e) => onActualizarConversacion(seleccionada.id, { modoControl: e.target.value as ModoControl })}
                        aria-label="Modo de control humano/IA"
                      >
                        {MODOS_CONTROL.map((m) => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void ejecutarClasificacion()}
                      disabled={clasificando || !onClasificar}
                    >
                      {clasificando ? 'Clasificando…' : 'Clasificar con IA'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onActualizarConversacion(seleccionada.id, { modoControl: 'humano' })}
                    >
                      Tomar control humano
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onActualizarConversacion(seleccionada.id, { modoControl: 'autonomo' })}
                    >
                      Devolver a IA autónoma
                    </button>
                  </div>
                  {seleccionada.resumenIa && (
                    <p className="muted small" style={{ marginTop: 6 }}>
                      <strong>Resumen IA:</strong> {seleccionada.resumenIa}
                    </p>
                  )}
                </div>
                <div className="chat-controls">
                  <label>
                    <span className="sr-only">Estado</span>
                    <select
                      className="input input-sm"
                      value={seleccionada.estado}
                      onChange={(e) => onActualizarConversacion(seleccionada.id, { estado: e.target.value as ConversationStatus })}
                      aria-label="Cambiar estado de la conversación"
                    >
                      {ESTADOS_CONVERSACION.map((e) => (
                        <option key={e.valor} value={e.valor}>{e.etiqueta}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Prioridad</span>
                    <select
                      className="input input-sm"
                      value={seleccionada.prioridad}
                      onChange={(e) => onActualizarConversacion(seleccionada.id, { prioridad: e.target.value as Priority })}
                      aria-label="Cambiar prioridad"
                    >
                      <option value="baja">Prioridad baja</option>
                      <option value="media">Prioridad media</option>
                      <option value="alta">Prioridad alta</option>
                    </select>
                  </label>
                </div>
              </header>

              <div className="chat-messages" aria-live="polite">
                {seleccionada.mensajes.length === 0 && (
                  <p className="muted small center">Todavía no hay mensajes en esta conversación simulada.</p>
                )}
                {seleccionada.mensajes.map((m) => (
                  <div key={m.id} className={`bubble-row bubble-${m.remitente}`}>
                    <div className="bubble">
                      <p className="bubble-sender">
                        {m.remitente === 'agente'
                          ? m.origen === 'ia' ? 'IA (agente autónomo)' : 'Tú (equipo humano)'
                          : (contactoSel?.nombreCompleto ?? 'Contacto')}
                        {m.estado === 'borrador' && ' · borrador IA'}
                        {m.adjuntoNombre ? ` · 📎 ${m.adjuntoNombre}` : ''}
                      </p>
                      <p>{m.texto}</p>
                      <p className="bubble-date">{formatearFechaHora(m.fechaHora)}</p>
                    </div>
                  </div>
                ))}
                <div ref={finChatRef} />
              </div>

              {borradorIA && (
                <div className="draft-box">
                  <p className="small"><strong>Borrador sugerido por IA (revísalo antes de enviar):</strong></p>
                  <p className="bubble-text">{borradorIA}</p>
                  <div className="row-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setBorrador(borradorIA); setBorradorIA(null); }}>
                      Usar en el editor
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBorradorIA(null)}>
                      Descartar
                    </button>
                  </div>
                </div>
              )}
              <div className="row-actions">
                <button type="button" className="btn btn-secondary btn-sm" disabled={generandoBorrador || !onSugerirBorrador} onClick={() => void generarBorrador()}>
                  {generandoBorrador ? 'Generando borrador…' : 'Sugerir respuesta (copiloto)'}
                </button>
                <span className="muted small">
                  {seleccionada.modoControl === 'humano'
                    ? 'Modo humano: la IA no puede responder automáticamente (bloqueo también en servidor).'
                    : seleccionada.modoControl === 'autonomo'
                      ? 'Modo autónomo: dentro de sus límites, la IA puede responder sola.'
                      : 'Modo copiloto: la IA sugiere; tú apruebas el envío.'}
                </span>
              </div>

              <form onSubmit={enviar} className="chat-form">
                <label className="sr-only" htmlFor="respuesta-conversacion">Escribir respuesta</label>
                <textarea
                  id="respuesta-conversacion"
                  className="input"
                  rows={2}
                  value={borrador}
                  onChange={(e) => setBorrador(e.target.value)}
                  placeholder="Escribe la respuesta… se guardará en el CRM y se intentará entregar por el canal si está configurado."
                />
                <button type="submit" className="btn btn-primary" disabled={!borrador.trim()}>
                  Enviar respuesta
                </button>
              </form>

              <form onSubmit={(e) => void guardarNota(e)} className="note-form">
                <label className="sr-only" htmlFor="nota-privada">Nota privada interna</label>
                <input
                  id="nota-privada"
                  className="input"
                  value={notaTexto}
                  onChange={(e) => setNotaTexto(e.target.value)}
                  placeholder="Nota privada interna (el cliente no la ve)…"
                />
                <button type="submit" className="btn btn-secondary btn-sm" disabled={!notaTexto.trim() || !onAgregarNota}>
                  Agregar nota
                </button>
              </form>
            </>
          )}
        </section>

        {/* Información del contacto */}
        <aside className="panel inbox-contact" aria-label="Información del contacto">
          <h2>Contacto</h2>
          {!seleccionada || !contactoSel ? (
            <p className="muted small">Selecciona una conversación para ver los datos del contacto.</p>
          ) : (
            <>
              <div className="contact-head">
                <Avatar nombre={contactoSel.nombreCompleto} tam="lg" />
                <div>
                  <strong>{contactoSel.nombreCompleto}</strong>
                  <p className="muted small">{contactoSel.empresa}</p>
                </div>
              </div>
              <dl className="detail-list">
                <div><dt>Correo</dt><dd>{contactoSel.correo}</dd></div>
                <div><dt>Teléfono</dt><dd>{contactoSel.telefono ?? '—'}</dd></div>
                <div><dt>Canal de origen</dt><dd>{contactoSel.canalOrigen}</dd></div>
                <div><dt>Registrado</dt><dd>{formatearFecha(contactoSel.fechaRegistro)}</dd></div>
                <div><dt>Etiquetas de la conversación</dt><dd><Etiquetas etiquetas={seleccionada.etiquetas} />{seleccionada.etiquetas.length === 0 && '—'}</dd></div>
                <div><dt>Notas</dt><dd>{contactoSel.notas || 'Sin notas.'}</dd></div>
                <div><dt>Categoría IA</dt><dd>{seleccionada.categoria ?? 'Sin clasificar'}</dd></div>
                <div><dt>Agente responsable</dt><dd>{seleccionada.agenteResponsable || 'Sin asignar'}</dd></div>
                <div><dt>Responsable comercial</dt><dd>{contactoSel.responsable || 'Sin asignar'}</dd></div>
              </dl>
              <button type="button" className="btn btn-secondary btn-block" onClick={() => onVerContacto(contactoSel.id)}>
                Ver contacto completo
              </button>
            </>
          )}
        </aside>
      </div>

      {mostrarNueva && (
        <Modal titulo="Nueva conversación simulada" descripcion="Se asocia a un contacto existente. No se envía nada a plataformas externas." onCerrar={() => setMostrarNueva(false)}>
          <form onSubmit={crearNueva} className="form">
            <Campo etiqueta="Contacto" obligatorio error={errorNueva}>
              <select className="input" value={nuevaContactoId} onChange={(e) => setNuevaContactoId(e.target.value)}>
                <option value="">— Selecciona un contacto —</option>
                {db.contactos.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombreCompleto} · {c.empresa}</option>
                ))}
              </select>
            </Campo>
            <div className="form-row">
              <Campo etiqueta="Canal" obligatorio>
                <select className="input" value={nuevaCanal} onChange={(e) => setNuevaCanal(e.target.value as Channel)}>
                  {CANALES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Prioridad">
                <select className="input" value={nuevaPrioridad} onChange={(e) => setNuevaPrioridad(e.target.value as Priority)}>
                  <option value="baja">Baja</option>
                  <option value="media">Media</option>
                  <option value="alta">Alta</option>
                </select>
              </Campo>
            </div>
            <Campo etiqueta="Primer mensaje (opcional, escrito por el contacto)">
              <textarea className="input" rows={3} value={nuevoMensaje} onChange={(e) => setNuevoMensaje(e.target.value)} placeholder="Ej. Hola, quiero pedir información sobre…" />
            </Campo>
            <p className="muted small">La conversación nace en estado <strong>Abierta</strong> y modo <strong>Copiloto</strong>.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setMostrarNueva(false)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Crear conversación</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
