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
  | 'conversaciones'
  | 'pipeline'
  | 'integraciones'
  | 'chatbot';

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
export function Dashboard({
  db,
  onAbrirConversacion,
  onIrA,
}: {
  db: CRMDatabase;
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

  return (
    <div className="module">
      <section className="stats-grid" aria-label="Indicadores principales">
        <TarjetaIndicador titulo="Contactos registrados" valor={String(indicadores.totalContactos)} detalle="Personas y empresas en el CRM" tono="azul" />
        <TarjetaIndicador titulo="Conversaciones abiertas" valor={String(indicadores.abiertas)} detalle="Esperando atención" tono="turquesa" />
        <TarjetaIndicador titulo="Conversaciones pendientes" valor={String(indicadores.pendientes)} detalle="En espera de seguimiento" tono="ambar" />
        <TarjetaIndicador titulo="Conversaciones resueltas" valor={String(indicadores.resueltas)} detalle="Ya cerradas" tono="verde" />
        <TarjetaIndicador titulo="Oportunidades activas" valor={String(indicadores.oportunidadesActivas)} detalle="En curso comercial" tono="azul" />
        <TarjetaIndicador titulo="Valor estimado (activas)" valor={formatearMoneda(indicadores.valorActivas)} detalle="Suma de etapas no cerradas" tono="turquesa" />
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
