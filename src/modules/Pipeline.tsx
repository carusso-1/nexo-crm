import { useMemo, useState } from 'react';
import { Modal } from '../components/Modal';
import { Badge, Campo, Vacio } from '../components/ui';
import {
  ETAPAS_OPORTUNIDAD,
  type CRMDatabase,
  type Opportunity,
  type OpportunityStage,
} from '../types/models';
import { formatearFecha, formatearMoneda } from '../utils/helpers';
import type { NuevaOportunidad } from '../hooks/useCRMStore';

interface Props {
  db: CRMDatabase;
  onCrear: (datos: NuevaOportunidad) => string | null;
  onActualizar: (id: string, datos: NuevaOportunidad) => string | null;
  onCambiarEtapa: (id: string, etapa: OpportunityStage) => void;
}

const VACIO: NuevaOportunidad = {
  nombre: '',
  contactoId: '',
  valorEstimado: 0,
  etapa: 'nuevo',
  notas: '',
};

function FormularioOportunidad({
  inicial,
  contactos,
  oportunidadId,
  alGuardar,
  alCancelar,
}: {
  inicial: NuevaOportunidad;
  contactos: CRMDatabase['contactos'];
  oportunidadId?: string;
  alGuardar: (datos: NuevaOportunidad) => string | null;
  alCancelar: () => void;
}) {
  const [datos, setDatos] = useState<NuevaOportunidad>(inicial);
  const [valorTexto, setValorTexto] = useState(String(inicial.valorEstimado || ''));
  const [errores, setErrores] = useState<Record<string, string>>({});

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const valor = Number(valorTexto.replace(',', '.'));
    const nuevos: Record<string, string> = {};
    if (!datos.nombre.trim()) nuevos.nombre = 'El nombre de la oportunidad es obligatorio.';
    if (!datos.contactoId) nuevos.contactoId = 'Selecciona un contacto asociado.';
    if (valorTexto.trim() === '' || Number.isNaN(valor) || valor < 0)
      nuevos.valor = 'Escribe un valor estimado válido en pesos (0 o mayor).';

    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;

    const error = alGuardar({
      nombre: datos.nombre.trim(),
      contactoId: datos.contactoId,
      valorEstimado: Math.round(valor),
      etapa: datos.etapa,
      notas: datos.notas.trim(),
    });
    if (!error) alCancelar();
  };

  return (
    <form onSubmit={enviar} className="form" noValidate>
      <Campo etiqueta="Nombre de la oportunidad" obligatorio error={errores.nombre}>
        <input
          className="input"
          value={datos.nombre}
          onChange={(e) => setDatos((p) => ({ ...p, nombre: e.target.value }))}
          placeholder="Ej. Desarrollo de tienda en línea"
          autoFocus
        />
      </Campo>
      <Campo etiqueta="Contacto asociado" obligatorio error={errores.contactoId}>
        <select
          className="input"
          value={datos.contactoId}
          onChange={(e) => setDatos((p) => ({ ...p, contactoId: e.target.value }))}
        >
          <option value="">— Selecciona un contacto —</option>
          {contactos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombreCompleto} · {c.empresa}
            </option>
          ))}
        </select>
      </Campo>
      <div className="form-row">
        <Campo etiqueta="Valor estimado (MXN)" obligatorio error={errores.valor}>
          <input
            className="input"
            inputMode="decimal"
            value={valorTexto}
            onChange={(e) => setValorTexto(e.target.value)}
            placeholder="Ej. 65000"
          />
        </Campo>
        <Campo etiqueta="Etapa actual" obligatorio>
          <select
            className="input"
            value={datos.etapa}
            onChange={(e) => setDatos((p) => ({ ...p, etapa: e.target.value as OpportunityStage }))}
          >
            {ETAPAS_OPORTUNIDAD.map((et) => (
              <option key={et.valor} value={et.valor}>{et.etiqueta}</option>
            ))}
          </select>
        </Campo>
      </div>
      <Campo etiqueta="Notas">
        <textarea
          className="input"
          rows={3}
          value={datos.notas}
          onChange={(e) => setDatos((p) => ({ ...p, notas: e.target.value }))}
          placeholder="Contexto comercial, próximos pasos…"
        />
      </Campo>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={alCancelar}>Cancelar</button>
        <button type="submit" className="btn btn-primary">
          {oportunidadId ? 'Guardar cambios' : 'Crear oportunidad'}
        </button>
      </div>
    </form>
  );
}

export function Pipeline({ db, onCrear, onActualizar, onCambiarEtapa }: Props) {
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [editando, setEditando] = useState<Opportunity | null>(null);

  const contactoDe = (id: string) => db.contactos.find((c) => c.id === id);

  const porEtapa = useMemo(
    () =>
      ETAPAS_OPORTUNIDAD.map((etapa) => {
        const lista = db.oportunidades.filter((o) => o.etapa === etapa.valor);
        return { ...etapa, lista, total: lista.reduce((s, o) => s + o.valorEstimado, 0) };
      }),
    [db.oportunidades],
  );

  const tonoEtapa = (etapa: OpportunityStage): 'azul' | 'turquesa' | 'ambar' | 'verde' | 'rojo' => {
    if (etapa === 'nuevo') return 'azul';
    if (etapa === 'contactado') return 'turquesa';
    if (etapa === 'negociacion') return 'ambar';
    if (etapa === 'ganado') return 'verde';
    return 'rojo';
  };

  return (
    <div className="module">
      <div className="module-toolbar module-toolbar-end">
        <button type="button" className="btn btn-primary" onClick={() => setMostrarCrear(true)}>
          + Nueva oportunidad
        </button>
      </div>

      <p className="muted small">
        Cambia la etapa desde la tarjeta: el tablero y el Dashboard se actualizan al instante
        y el cambio se guarda en este navegador.
      </p>

      <div className="pipeline-board">
        {porEtapa.map((columna) => (
          <section key={columna.valor} className="pipeline-column" aria-label={columna.etiqueta}>
            <header className="pipeline-col-header">
              <h2>{columna.etiqueta}</h2>
              <Badge tono={tonoEtapa(columna.valor)}>{columna.lista.length}</Badge>
            </header>
            <p className="pipeline-col-total">{formatearMoneda(columna.total)}</p>

            {columna.lista.length === 0 ? (
              <p className="pipeline-empty">Sin oportunidades aquí.</p>
            ) : (
              columna.lista.map((o) => {
                const contacto = contactoDe(o.contactoId);
                return (
                  <article key={o.id} className="opp-card">
                    <h3>{o.nombre}</h3>
                    <p className="opp-contact">
                      {contacto?.nombreCompleto ?? 'Contacto eliminado'}
                      {contacto && <span className="muted block small">{contacto.empresa}</span>}
                    </p>
                    <p className="opp-value">{formatearMoneda(o.valorEstimado)}</p>
                    <p className="muted small">Creada el {formatearFecha(o.fechaCreacion)}</p>
                    {o.notas && <p className="opp-notes">{o.notas}</p>}
                    <div className="opp-actions">
                      <label className="opp-stage-label">
                        <span className="sr-only">Mover {o.nombre} a otra etapa</span>
                        <select
                          className="input input-sm"
                          value={o.etapa}
                          onChange={(e) => onCambiarEtapa(o.id, e.target.value as OpportunityStage)}
                          aria-label={`Etapa de ${o.nombre}`}
                        >
                          {ETAPAS_OPORTUNIDAD.map((et) => (
                            <option key={et.valor} value={et.valor}>{et.etiqueta}</option>
                          ))}
                        </select>
                      </label>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditando(o)}>
                        Editar
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        ))}
      </div>

      {db.oportunidades.length === 0 && (
        <Vacio titulo="Todavía no hay oportunidades" texto="Crea la primera oportunidad con el botón superior." />
      )}

      {mostrarCrear && (
        <Modal titulo="Nueva oportunidad comercial" descripcion="Asóciala a un contacto existente y escribe el valor estimado en pesos mexicanos." onCerrar={() => setMostrarCrear(false)}>
          <FormularioOportunidad inicial={VACIO} contactos={db.contactos} alGuardar={onCrear} alCancelar={() => setMostrarCrear(false)} />
        </Modal>
      )}

      {editando && (
        <Modal titulo="Editar oportunidad" descripcion={editando.nombre} onCerrar={() => setEditando(null)}>
          <FormularioOportunidad
            inicial={{
              nombre: editando.nombre,
              contactoId: editando.contactoId,
              valorEstimado: editando.valorEstimado,
              etapa: editando.etapa,
              notas: editando.notas,
            }}
            contactos={db.contactos}
            oportunidadId={editando.id}
            alGuardar={(datos) => onActualizar(editando.id, datos)}
            alCancelar={() => setEditando(null)}
          />
        </Modal>
      )}
    </div>
  );
}
