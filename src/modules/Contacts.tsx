import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../components/Modal';
import { Avatar, Badge, Campo, Etiquetas, Vacio, badgeEstado } from '../components/ui';
import type { Contact, CRMDatabase } from '../types/models';
import { ORIGENES_CONTACTO, etiquetaEtapa } from '../types/models';
import { formatearFecha } from '../utils/helpers';
import type { NuevoContacto } from '../hooks/useCRMStore';

interface Props {
  db: CRMDatabase;
  focusContactoId: string | null;
  onCrear: (datos: NuevoContacto) => string | null;
  onActualizar: (id: string, datos: NuevoContacto) => string | null;
  onVerificarDuplicado: (correo: string, excluirId?: string) => boolean;
  onAbrirConversacion: (id: string) => void;
  onIrAPipeline: () => void;
}

const VACIO: NuevoContacto = {
  nombreCompleto: '',
  correo: '',
  telefono: '',
  empresa: '',
  canalOrigen: 'WhatsApp',
  etiquetas: [],
  notas: '',
  responsable: '',
  camposPersonalizados: {},
};

function aTextoEtiquetas(etiquetas: string[]): string {
  return etiquetas.join(', ');
}

function desdeTextoEtiquetas(texto: string): string[] {
  return texto
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FormularioContacto({
  inicial,
  contactoId,
  verificarDuplicado,
  alGuardar,
  alCancelar,
}: {
  inicial: NuevoContacto;
  contactoId?: string;
  verificarDuplicado: (correo: string, excluirId?: string) => boolean;
  alGuardar: (datos: NuevoContacto) => string | null;
  alCancelar: () => void;
}) {
  const [datos, setDatos] = useState<NuevoContacto>(inicial);
  const [etiquetasTexto, setEtiquetasTexto] = useState(aTextoEtiquetas(inicial.etiquetas));
  const [errores, setErrores] = useState<Record<string, string>>({});

  const campo = (clave: keyof NuevoContacto) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setDatos((prev) => ({ ...prev, [clave]: e.target.value }));

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const nuevos: Record<string, string> = {};
    if (!datos.nombreCompleto.trim()) nuevos.nombreCompleto = 'El nombre completo es obligatorio.';
    if (!datos.correo.trim()) nuevos.correo = 'El correo electrónico es obligatorio.';
    else if (!CORREO_RE.test(datos.correo.trim())) nuevos.correo = 'Escribe un correo válido, por ejemplo: nombre@empresa.ejemplo';
    else if (verificarDuplicado(datos.correo, contactoId)) nuevos.correo = 'Ya existe un contacto con este correo.';
    if (!datos.empresa.trim()) nuevos.empresa = 'La empresa es obligatoria.';

    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;

    const error = alGuardar({
      ...datos,
      nombreCompleto: datos.nombreCompleto.trim(),
      correo: datos.correo.trim(),
      empresa: datos.empresa.trim(),
      notas: datos.notas.trim(),
      etiquetas: desdeTextoEtiquetas(etiquetasTexto),
    });
    if (!error) alCancelar();
  };

  return (
    <form onSubmit={enviar} className="form" noValidate>
      <Campo etiqueta="Nombre completo" obligatorio error={errores.nombreCompleto}>
        <input className="input" value={datos.nombreCompleto} onChange={campo('nombreCompleto')} placeholder="Ej. María Fernanda López" autoFocus />
      </Campo>
      <div className="form-row">
        <Campo etiqueta="Correo electrónico" obligatorio error={errores.correo}>
          <input className="input" type="email" value={datos.correo} onChange={campo('correo')} placeholder="nombre@empresa.ejemplo" />
        </Campo>
        <Campo etiqueta="Teléfono (opcional)">
          <input className="input" value={datos.telefono ?? ''} onChange={campo('telefono')} placeholder="55 0000 0000" />
        </Campo>
      </div>
      <div className="form-row">
        <Campo etiqueta="Empresa" obligatorio error={errores.empresa}>
          <input className="input" value={datos.empresa} onChange={campo('empresa')} placeholder="Nombre de la empresa" />
        </Campo>
        <Campo etiqueta="Canal de origen" obligatorio>
          <select className="input" value={datos.canalOrigen} onChange={campo('canalOrigen')}>
            {ORIGENES_CONTACTO.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </Campo>
      </div>
      <div className="form-row">
        <Campo etiqueta="Responsable comercial">
          <input className="input" value={datos.responsable ?? ''} onChange={campo('responsable')} placeholder="Nombre del responsable" />
        </Campo>
        <Campo etiqueta="RFC / ID fiscal (campo personalizado)">
          <input
            className="input"
            value={datos.camposPersonalizados?.rfc ?? ''}
            onChange={(e) => setDatos((p) => ({ ...p, camposPersonalizados: { ...(p.camposPersonalizados ?? {}), rfc: e.target.value } }))}
            placeholder="Opcional"
          />
        </Campo>
      </div>
      <Campo etiqueta="Etiquetas (separadas por comas)">
        <input className="input" value={etiquetasTexto} onChange={(e) => setEtiquetasTexto(e.target.value)} placeholder="pyme, marketing" />
      </Campo>
      <Campo etiqueta="Notas">
        <textarea className="input" rows={3} value={datos.notas} onChange={campo('notas')} placeholder="Contexto útil sobre este contacto…" />
      </Campo>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={alCancelar}>Cancelar</button>
        <button type="submit" className="btn btn-primary">{contactoId ? 'Guardar cambios' : 'Registrar contacto'}</button>
      </div>
    </form>
  );
}

export function Contacts({ db, focusContactoId, onCrear, onActualizar, onVerificarDuplicado, onAbrirConversacion, onIrAPipeline }: Props) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroCanal, setFiltroCanal] = useState<string>('todos');
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [editando, setEditando] = useState<Contact | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);

  // Cuando desde Conversaciones se pide "ver contacto", abrimos su detalle.
  useEffect(() => {
    if (focusContactoId) setDetalleId(focusContactoId);
  }, [focusContactoId]);

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return db.contactos.filter((c) => {
      if (filtroCanal !== 'todos' && c.canalOrigen !== filtroCanal) return false;
      if (!texto) return true;
      return (
        c.nombreCompleto.toLowerCase().includes(texto) ||
        c.correo.toLowerCase().includes(texto) ||
        c.empresa.toLowerCase().includes(texto)
      );
    });
  }, [db.contactos, busqueda, filtroCanal]);

  const detalle = db.contactos.find((c) => c.id === detalleId) ?? null;
  const convDelDetalle = detalle
    ? db.conversaciones.filter((cv) => cv.contactoId === detalle.id)
    : [];
  const oppDelDetalle = detalle
    ? db.oportunidades.filter((o) => o.contactoId === detalle.id)
    : [];

  return (
    <div className="module">
      <div className="module-toolbar">
        <div className="toolbar-search">
          <input
            className="input"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, correo o empresa…"
            aria-label="Buscar contactos"
          />
          <select
            className="input"
            value={filtroCanal}
            onChange={(e) => setFiltroCanal(e.target.value)}
            aria-label="Filtrar por canal de origen"
          >
            <option value="todos">Todos los canales</option>
            {ORIGENES_CONTACTO.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setMostrarCrear(true)}>
          + Nuevo contacto
        </button>
      </div>

      <p className="muted small">
        {filtrados.length} de {db.contactos.length} contactos
      </p>

      {filtrados.length === 0 ? (
        <Vacio titulo="Sin resultados" texto="Prueba con otra búsqueda o registra un contacto nuevo." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Contacto</th>
                <th>Empresa</th>
                <th>Teléfono</th>
                <th>Origen</th>
                <th>Registro</th>
                <th><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="cell-person">
                      <Avatar nombre={c.nombreCompleto} tam="sm" />
                      <span>
                        <strong>{c.nombreCompleto}</strong>
                        <span className="muted block small">{c.correo}</span>
                        <Etiquetas etiquetas={c.etiquetas} />
                      </span>
                    </div>
                  </td>
                  <td>{c.empresa}</td>
                  <td>{c.telefono ?? '—'}</td>
                  <td><Badge tono="azul">{c.canalOrigen}</Badge></td>
                  <td>{formatearFecha(c.fechaRegistro)}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetalleId(c.id)}>Ver</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditando(c)}>Editar</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mostrarCrear && (
        <Modal titulo="Registrar contacto nuevo" descripcion="Los campos con * son obligatorios. El correo no puede repetirse." onCerrar={() => setMostrarCrear(false)}>
          <FormularioContacto inicial={VACIO} verificarDuplicado={onVerificarDuplicado} alGuardar={onCrear} alCancelar={() => setMostrarCrear(false)} />
        </Modal>
      )}

      {editando && (
        <Modal titulo="Editar contacto" descripcion={editando.nombreCompleto} onCerrar={() => setEditando(null)}>
          <FormularioContacto
            inicial={{
              nombreCompleto: editando.nombreCompleto,
              correo: editando.correo,
              telefono: editando.telefono ?? '',
              empresa: editando.empresa,
              empresaId: editando.empresaId,
              canalOrigen: editando.canalOrigen,
              etiquetas: editando.etiquetas,
              notas: editando.notas,
              responsable: editando.responsable ?? '',
              camposPersonalizados: editando.camposPersonalizados ?? {},
            }}
            contactoId={editando.id}
            verificarDuplicado={onVerificarDuplicado}
            alGuardar={(datos) => onActualizar(editando.id, datos)}
            alCancelar={() => setEditando(null)}
          />
        </Modal>
      )}

      {detalle && (
        <Modal titulo={detalle.nombreCompleto} descripcion={`${detalle.empresa} · Registrado el ${formatearFecha(detalle.fechaRegistro)}`} onCerrar={() => setDetalleId(null)} ancho="amplio">
          <div className="detail-grid">
            <dl className="detail-list">
              <div><dt>Correo</dt><dd>{detalle.correo}</dd></div>
              <div><dt>Teléfono</dt><dd>{detalle.telefono ?? '—'}</dd></div>
              <div><dt>Empresa</dt><dd>{detalle.empresa}</dd></div>
              <div><dt>Canal de origen</dt><dd><Badge tono="azul">{detalle.canalOrigen}</Badge></dd></div>
              <div><dt>Responsable</dt><dd>{detalle.responsable || 'Sin asignar'}</dd></div>
              {detalle.camposPersonalizados?.rfc && (
                <div><dt>RFC / ID fiscal</dt><dd>{detalle.camposPersonalizados.rfc}</dd></div>
              )}
              <div><dt>Etiquetas</dt><dd><Etiquetas etiquetas={detalle.etiquetas} />{detalle.etiquetas.length === 0 && '—'}</dd></div>
              <div><dt>Notas</dt><dd>{detalle.notas || 'Sin notas.'}</dd></div>
            </dl>

            <div className="detail-sections">
              <section>
                <h3>Conversaciones asociadas ({convDelDetalle.length})</h3>
                {convDelDetalle.length === 0 ? (
                  <p className="muted small">Este contacto aún no tiene conversaciones.</p>
                ) : (
                  <ul className="mini-list">
                    {convDelDetalle.map((cv) => {
                      const est = badgeEstado(cv.estado);
                      return (
                        <li key={cv.id}>
                          <span>{cv.canal} · {cv.mensajes.length} mensajes</span>
                          <Badge tono={est.tono}>{est.etiqueta}</Badge>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setDetalleId(null); onAbrirConversacion(cv.id); }}>
                            Ver
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section>
                <h3>Oportunidades asociadas ({oppDelDetalle.length})</h3>
                {oppDelDetalle.length === 0 ? (
                  <p className="muted small">Este contacto aún no tiene oportunidades.</p>
                ) : (
                  <ul className="mini-list">
                    {oppDelDetalle.map((o) => (
                      <li key={o.id}>
                        <span>{o.nombre} · {formatearFecha(o.fechaCreacion)}</span>
                        <Badge tono="turquesa">{etiquetaEtapa(o.etapa)}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDetalleId(null); onIrAPipeline(); }}>
                  Ir al pipeline comercial
                </button>
              </section>

              <button type="button" className="btn btn-primary" onClick={() => { setDetalleId(null); setEditando(detalle); }}>
                Editar este contacto
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
