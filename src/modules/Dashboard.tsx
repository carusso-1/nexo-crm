import { useMemo } from 'react';
import { Avatar, Badge, badgeEstado, Vacio } from '../components/ui';
import {
  ETAPAS_OPORTUNIDAD,
  esEtapaActiva,
  type CRMDatabase,
} from '../types/models';
import {
  formatearFechaHora,
  formatearMoneda,
  ultimoMensajeText,
} from '../utils/helpers';

export type Vista =
  | 'dashboard'
  | 'contactos'
  | 'empresas'
  | 'conversaciones'
  | 'pipeline'
  | 'tareas'
  | 'agentes'
  | 'conocimiento'
  | 'automatizaciones'
  | 'integraciones'
  | 'chatbot'
  | 'analitica'
  | 'equipo'
  | 'configuracion';

function TarjetaIndicador({
  titulo,
  valor,
  detalle,
  tono,
}: {
  titulo: string;
  valor: string;
  detalle: string;
  tono: string;
}) {
  return (
    <article className={`stat-card stat-${tono}`}>
      <p className="stat-title">{titulo}</p>
      <p className="stat-value">{valor}</p>
      <p className="stat-detail">{detalle}</p>
    </article>
  );
}

/**
 * Dashboard: TODOS los indicadores se calculan en vivo desde `db`.
 * Nada está hardcodeado: si cambia un contacto/conversación/oportunidad,
 * estas cifras cambian porque dependen del mismo estado global.
 */
const ESCENARIOS_DEMO = [
  { titulo: 'Cliente interesado en comprar', texto: 'Hola, me interesa el sistema de inventario para mi tienda. ¿Tienen precios para 3 sucursales?' },
  { titulo: 'Cliente que solicita una cotización', texto: 'Necesito cotización formal para 20 licencias con instalación esta semana, por favor.' },
  { titulo: 'Cliente con una queja', texto: 'Estoy muy molesto: pedí soporte hace tres días y nadie me ha respondido. Esto ya es inaceptable.' },
  { titulo: 'Cliente que solicita información', texto: '¿Cuáles son sus horarios de atención y si atienden los sábados?' },
  { titulo: 'Cliente que requiere atención humana', texto: 'Necesito hablar con una persona sobre un reembolso grande, por favor pásenme a un asesor.' },
];

export function Dashboard({
  db,
  onCrearConversacion,
  onAbrirConversacion,
  onIrA,
}: {
  db: CRMDatabase;
  onCrearConversacion?: (datos: {
    contactoId: string;
    canal: 'Página web';
    mensajeInicial?: string;
  }) => { id: string } | null;
  onAbrirConversacion: (id: string) => void;
  onIrA: (vista: Vista) => void;
}) {
  const indicadores = useMemo(() => {
    const abiertas = db.conversaciones.filter((c) => c.estado === 'abierta').length;
    const pendientes = db.conversaciones.filter((c) => c.estado === 'pendiente').length;
    const resueltas = db.conversaciones.filter((c) => c.estado === 'resuelta').length;
    const activas = db.oportunidades.filter((o) => esEtapaActiva(o.etapa));
    const valorActivas = activas.reduce((suma, o) => suma + o.valorEstimado, 0);
    return {
      totalContactos: db.contactos.length,
      abiertas,
      pendientes,
      resueltas,
      oportunidadesActivas: activas.length,
      valorActivas,
    };
  }, [db]);

  const recientes = useMemo(
    () =>
      [...db.conversaciones]
        .sort((a, b) => b.fechaUltimoMensaje.localeCompare(a.fechaUltimoMensaje))
        .slice(0, 5),
    [db.conversaciones],
  );

  const resumenPipeline = useMemo(
    () =>
      ETAPAS_OPORTUNIDAD.map((etapa) => {
        const delEtapa = db.oportunidades.filter((o) => o.etapa === etapa.valor);
        return {
          ...etapa,
          cantidad: delEtapa.length,
          valor: delEtapa.reduce((s, o) => s + o.valorEstimado, 0),
        };
      }),
    [db.oportunidades],
  );
  const maxPipeline = Math.max(1, ...resumenPipeline.map((r) => r.cantidad));

  const contactoDe = (id: string) =>
    db.contactos.find((c) => c.id === id);

  const extendidas = useMemo(() => {
    const mensajesIa = db.conversaciones.reduce(
      (s, c) => s + c.mensajes.filter((m) => m.origen === 'ia').length, 0);
    const mensajesHumanos = db.conversaciones.reduce(
      (s, c) => s + c.mensajes.filter((m) => m.remitente === 'agente' && m.origen !== 'ia').length, 0);
    const escalados = db.conversaciones.filter((c) => c.modoControl === 'humano').length;
    let sumaResp = 0; let cuentaResp = 0;
    for (const conv of db.conversaciones) {
      const primero = [...conv.mensajes].filter((m) => m.remitente === 'contacto').sort((a, b) => a.fechaHora.localeCompare(b.fechaHora))[0];
      const respuesta = [...conv.mensajes].filter((m) => m.remitente === 'agente').sort((a, b) => a.fechaHora.localeCompare(b.fechaHora))
        .find((m) => !primero || m.fechaHora >= primero.fechaHora);
      if (primero && respuesta) {
        sumaResp += new Date(respuesta.fechaHora).getTime() - new Date(primero.fechaHora).getTime();
        cuentaResp += 1;
      }
    }
    const minutos = cuentaResp > 0 ? Math.round(sumaResp / cuentaResp / 60000) : null;
    return {
      mensajesIa,
      mensajesHumanos,
      escalados,
      tiempoRespuesta: minutos === null ? 'sin datos' : minutos < 60 ? `${minutos} min` : `${(minutos / 60).toFixed(1)} h`,
      nuevosContactos: db.contactos.filter((c) => {
        const dias = (Date.now() - new Date(c.fechaRegistro).getTime()) / 86400000;
        return dias <= 30;
      }).length,
    };
  }, [db]);

  const destinoSimulador = db.contactos[0]?.id;

  const simularMensaje = (escenario: (typeof ESCENARIOS_DEMO)[number]) => {
    if (!destinoSimulador || !onCrearConversacion) return;
    const creada = onCrearConversacion({
      contactoId: destinoSimulador,
      canal: 'Página web',
      mensajeInicial: `[Simulación demo] ${escenario.texto}`,
    });
    if (creada) onAbrirConversacion(creada.id);
  };

  return (
    <div className="module">
      <section className="stats-grid" aria-label="Indicadores principales">
        <TarjetaIndicador titulo="Contactos registrados" valor={String(indicadores.totalContactos)} detalle={`${extendidas.nuevosContactos} nuevos (30 días)`} tono="azul" />
        <TarjetaIndicador titulo="Conversaciones abiertas" valor={String(indicadores.abiertas)} detalle="Esperando atención" tono="turquesa" />
        <TarjetaIndicador titulo="Conversaciones pendientes" valor={String(indicadores.pendientes)} detalle="En espera de seguimiento" tono="ambar" />
        <TarjetaIndicador titulo="Conversaciones resueltas" valor={String(indicadores.resueltas)} detalle="Ya cerradas" tono="verde" />
        <TarjetaIndicador titulo="Oportunidades activas" valor={String(indicadores.oportunidadesActivas)} detalle="En curso comercial" tono="azul" />
        <TarjetaIndicador titulo="Valor estimado (activas)" valor={formatearMoneda(indicadores.valorActivas)} detalle="Suma de etapas no cerradas" tono="turquesa" />
        <TarjetaIndicador titulo="Atención IA" valor={String(extendidas.mensajesIa)} detalle="Mensajes generados por IA" tono="turquesa" />
        <TarjetaIndicador titulo="Atención humana" valor={String(extendidas.mensajesHumanos)} detalle="Respuestas del equipo" tono="azul" />
        <TarjetaIndicador titulo="Escalados a humano" valor={String(extendidas.escalados)} detalle="En modo humano ahora" tono="ambar" />
        <TarjetaIndicador titulo="1ª respuesta (prom.)" valor={extendidas.tiempoRespuesta} detalle="Calculado de tus mensajes" tono="verde" />
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2>Simulador de mensajes entrantes (demo)</h2>
        </div>
        <p className="muted small">
          Escenarios ficticios que crean una conversación «Página web» marcada como simulación.
          Sirven para probar bandeja, clasificación y escalamiento sin credenciales reales.
        </p>
        <div className="row-actions" style={{ marginTop: 10 }}>
          {ESCENARIOS_DEMO.map((escenario) => (
            <button
              key={escenario.titulo}
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!destinoSimulador}
              onClick={() => simularMensaje(escenario)}
              title={escenario.texto}
            >
              {escenario.titulo}
            </button>
          ))}
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header">
            <h2>Conversaciones recientes</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onIrA('conversaciones')}>
              Ver bandeja
            </button>
          </div>
          {recientes.length === 0 ? (
            <Vacio titulo="Sin conversaciones" texto="Cuando registres conversaciones, aparecerán aquí ordenadas por actividad." />
          ) : (
            <ul className="recent-list">
              {recientes.map((conv) => {
                const contacto = contactoDe(conv.contactoId);
                const estado = badgeEstado(conv.estado);
                return (
                  <li key={conv.id}>
                    <button type="button" className="recent-item" onClick={() => onAbrirConversacion(conv.id)}>
                      <Avatar nombre={contacto?.nombreCompleto ?? '?'} tam="sm" />
                      <span className="recent-main">
                        <span className="recent-top">
                          <strong>{contacto?.nombreCompleto ?? 'Contacto eliminado'}</strong>
                          <Badge tono="azul">{conv.canal}</Badge>
                          <Badge tono={estado.tono}>{estado.etiqueta}</Badge>
                        </span>
                        <span className="recent-snippet">{ultimoMensajeText(conv)}</span>
                        <span className="muted small">{formatearFechaHora(conv.fechaUltimoMensaje)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>Resumen del pipeline comercial</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onIrA('pipeline')}>
              Abrir pipeline
            </button>
          </div>
          <ul className="pipeline-bars">
            {resumenPipeline.map((r) => (
              <li key={r.valor}>
                <span className="pipeline-bar-label">{r.etiqueta}</span>
                <span className="pipeline-bar-track" aria-hidden="true">
                  <span
                    className="pipeline-bar-fill"
                    style={{ width: `${Math.round((r.cantidad / maxPipeline) * 100)}%` }}
                  />
                </span>
                <span className="pipeline-bar-data">
                  {r.cantidad} · {formatearMoneda(r.valor)}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Las oportunidades en etapas “Nuevo prospecto”, “Contactado” y “En negociación” se consideran activas.
          </p>
        </section>
      </div>
    </div>
  );
}
