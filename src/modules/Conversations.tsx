import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { Avatar, Badge, Campo, Etiquetas, Vacio, badgeEstado, badgePrioridad } from '../components/ui';
import {
  CANALES,
  ESTADOS_CONVERSACION,
  type Channel,
  type ConversationStatus,
  type CRMDatabase,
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
    cambios: Partial<Pick<import('../types/models').Conversation, 'estado' | 'prioridad'>>,
  ) => void;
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
}: Props) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [filtroCanal, setFiltroCanal] = useState<string>('todos');
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null);
  const [borrador, setBorrador] = useState('');
  const [mostrarNueva, setMostrarNueva] = useState(false);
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
                    Último mensaje: {formatearFechaHora(seleccionada.fechaUltimoMensaje)}
                  </p>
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
                        {m.remitente === 'agente' ? 'Tú (respuesta simulada)' : (contactoSel?.nombreCompleto ?? 'Contacto')}
                      </p>
                      <p>{m.texto}</p>
                      <p className="bubble-date">{formatearFechaHora(m.fechaHora)}</p>
                    </div>
                  </div>
                ))}
                <div ref={finChatRef} />
              </div>

              <form onSubmit={enviar} className="chat-form">
                <label className="sr-only" htmlFor="respuesta-simulada">Escribir respuesta simulada</label>
                <textarea
                  id="respuesta-simulada"
                  className="input"
                  rows={2}
                  value={borrador}
                  onChange={(e) => setBorrador(e.target.value)}
                  placeholder="Escribe una respuesta simulada… (no se enviará a ninguna plataforma)"
                />
                <button type="submit" className="btn btn-primary" disabled={!borrador.trim()}>
                  Enviar respuesta simulada
                </button>
              </form>
              <p className="muted small">La respuesta se guarda solo en el LocalStorage de este navegador.</p>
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
            <p className="muted small">La conversación nace en estado <strong>Abierta</strong>.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setMostrarNueva(false)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Crear conversación simulada</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
