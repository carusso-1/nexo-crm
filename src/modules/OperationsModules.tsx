import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '../components/Modal';
import { Badge, Campo, Vacio } from '../components/ui';
import {
  alternarWorkflow,
  actualizarEmpresa,
  actualizarTarea,
  actualizarWorkspace,
  crearDocumentoKb,
  crearEmpresa,
  crearTarea,
  guardarAgente,
  listarAgentes,
  listarBasesKb,
  listarDocumentosKb,
  listarEjecuciones,
  listarEmpresas,
  listarMiembros,
  listarTareas,
  listarWorkflows,
  obtenerWorkspace,
  tokenDeSesion,
  type Agente,
  type BaseKb,
  type DocumentoKb,
  type EjecucionAgente,
  type Empresa,
  type Miembro,
  type Tarea,
  type Workflow,
} from '../services/operationsApi';
import type { CRMDatabase } from '../types/models';
import { formatearFecha, formatearFechaHora, formatearMoneda } from '../utils/helpers';

interface PropsBase {
  workspaceId: string | null;
  modo: string;
  notificar: (tipo: 'exito' | 'error', texto: string) => void;
}

function useRefresco(workspaceId: string | null, recargarDeps: unknown[] = []) {
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    setCargando(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, ...recargarDeps]);
  return { cargando, setCargando };
}

const VACIO_EMPRESA: Omit<Empresa, 'id' | 'fechaCreacion'> = {
  nombre: '', industria: '', sitioWeb: '', telefono: '', correo: '', direccion: '', notas: '',
};

export function CompaniesModule({ db, workspaceId, modo, notificar }: PropsBase & { db: CRMDatabase }) {
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [editando, setEditando] = useState<Empresa | null>(null);
  const [form, setForm] = useState(VACIO_EMPRESA);
  const [detalle, setDetalle] = useState<Empresa | null>(null);
  const { cargando, setCargando } = useRefresco(workspaceId);

  const recargar = useCallback(async () => {
    if (!workspaceId) { setCargando(false); return; }
    try {
      setEmpresas(await listarEmpresas(workspaceId));
    } catch (e) {
      notificar('error', e instanceof Error ? e.message : 'No se pudieron leer las empresas.');
    } finally {
      setCargando(false);
    }
  }, [workspaceId, notificar, setCargando]);

  useEffect(() => { void recargar(); }, [recargar]);

  const contactosDe = useCallback(
    (empresa: Empresa) => db.contactos.filter((c) => c.empresaId === empresa.id || c.empresa === empresa.nombre),
    [db.contactos],
  );

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !form.nombre.trim()) return;
    try {
      if (editando) await actualizarEmpresa(editando.id, form);
      else await crearEmpresa(workspaceId, form);
      notificar('exito', editando ? 'Empresa actualizada.' : 'Empresa creada.');
      setMostrarCrear(false);
      setEditando(null);
      setForm(VACIO_EMPRESA);
      await recargar();
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  const formulario = (
    <form onSubmit={(e) => void guardar(e)} className="form">
      <Campo etiqueta="Nombre de la empresa" obligatorio>
        <input className="input" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
      </Campo>
      <div className="form-row">
        <Campo etiqueta="Industria">
          <input className="input" value={form.industria} onChange={(e) => setForm({ ...form, industria: e.target.value })} />
        </Campo>
        <Campo etiqueta="Sitio web">
          <input className="input" value={form.sitioWeb} onChange={(e) => setForm({ ...form, sitioWeb: e.target.value })} />
        </Campo>
      </div>
      <div className="form-row">
        <Campo etiqueta="Teléfono">
          <input className="input" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
        </Campo>
        <Campo etiqueta="Correo">
          <input className="input" type="email" value={form.correo} onChange={(e) => setForm({ ...form, correo: e.target.value })} />
        </Campo>
      </div>
      <Campo etiqueta="Dirección">
        <input className="input" value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
      </Campo>
      <Campo etiqueta="Notas">
        <textarea className="input" rows={3} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
      </Campo>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={() => { setMostrarCrear(false); setEditando(null); }}>Cancelar</button>
        <button type="submit" className="btn btn-primary">{editando ? 'Guardar cambios' : 'Crear empresa'}</button>
      </div>
    </form>
  );

  if (!workspaceId) {
    return <Vacio titulo="Empresas disponibles en modo Supabase" texto="Inicia sesión para gestionar empresas de tu workspace." />;
  }

  return (
    <div className="module">
      <div className="module-toolbar module-toolbar-end">
        <button type="button" className="btn btn-primary" onClick={() => { setForm(VACIO_EMPRESA); setMostrarCrear(true); }}>
          + Nueva empresa
        </button>
      </div>
      {cargando ? (
        <p className="muted">Cargando empresas…</p>
      ) : empresas.length === 0 ? (
        <Vacio titulo="Sin empresas registradas" texto="Crea la primera empresa de tu workspace." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Empresa</th><th>Industria</th><th>Contacto</th><th>Teléfono</th><th>Registrada</th><th /></tr></thead>
            <tbody>
              {empresas.map((emp) => (
                <tr key={emp.id}>
                  <td><strong>{emp.nombre}</strong><span className="muted block small">{emp.direccion || 'Sin dirección'}</span></td>
                  <td>{emp.industria || '—'}</td>
                  <td>{emp.correo || '—'}</td>
                  <td>{emp.telefono || '—'}</td>
                  <td>{formatearFecha(emp.fechaCreacion)}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetalle(emp)}>Ver</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setForm({ nombre: emp.nombre, industria: emp.industria, sitioWeb: emp.sitioWeb, telefono: emp.telefono, correo: emp.correo, direccion: emp.direccion, notas: emp.notas }); setEditando(emp); }}>Editar</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(mostrarCrear || editando) && (
        <Modal titulo={editando ? 'Editar empresa' : 'Nueva empresa'} onCerrar={() => { setMostrarCrear(false); setEditando(null); }}>
          {formulario}
        </Modal>
      )}

      {detalle && (
        <Modal titulo={detalle.nombre} descripcion={`${detalle.industria || 'Sin industria'} · ${formatearFecha(detalle.fechaCreacion)}`} onCerrar={() => setDetalle(null)} ancho="amplio">
          <dl className="detail-list">
            <div><dt>Sitio web</dt><dd>{detalle.sitioWeb || '—'}</dd></div>
            <div><dt>Correo</dt><dd>{detalle.correo || '—'}</dd></div>
            <div><dt>Teléfono</dt><dd>{detalle.telefono || '—'}</dd></div>
            <div><dt>Dirección</dt><dd>{detalle.direccion || '—'}</dd></div>
            <div><dt>Notas</dt><dd>{detalle.notas || 'Sin notas.'}</dd></div>
          </dl>
          <h3>Contactos asociados ({contactosDe(detalle).length})</h3>
          {contactosDe(detalle).length === 0 ? (
            <p className="muted small">Aún no hay contactos vinculados a esta empresa.</p>
          ) : (
            <ul className="mini-list">
              {contactosDe(detalle).map((c) => (
                <li key={c.id}><span>{c.nombreCompleto} · {c.correo}</span><Badge tono="azul">{c.canalOrigen}</Badge></li>
              ))}
            </ul>
          )}
          <button type="button" className="btn btn-primary" onClick={() => { setDetalle(null); setEditando(detalle); setForm({ nombre: detalle.nombre, industria: detalle.industria, sitioWeb: detalle.sitioWeb, telefono: detalle.telefono, correo: detalle.correo, direccion: detalle.direccion, notas: detalle.notas }); }}>
            Editar empresa
          </button>
        </Modal>
      )}
      <p className="muted small">Modo: {modo === 'supabase' ? 'Supabase (persistente)' : 'local'}.</p>
    </div>
  );
}

const VACIO_TAREA = { titulo: '', descripcion: '', prioridad: 'media', contactoId: '', asignadoNombre: '', fechaVencimiento: '' };

function tonoPrioridad(p: string) {
  if (p === 'alta') return 'rojo' as const;
  if (p === 'media') return 'ambar' as const;
  return 'gris' as const;
}

export function TasksModule({ db, workspaceId, notificar }: PropsBase & { db: CRMDatabase }) {
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [form, setForm] = useState(VACIO_TAREA);
  const { cargando, setCargando } = useRefresco(workspaceId);

  const recargar = useCallback(async () => {
    if (!workspaceId) { setCargando(false); return; }
    try {
      setTareas(await listarTareas(workspaceId));
    } catch (e) {
      notificar('error', e instanceof Error ? e.message : 'No se pudieron leer las tareas.');
    } finally {
      setCargando(false);
    }
  }, [workspaceId, notificar, setCargando]);

  useEffect(() => { void recargar(); }, [recargar]);

  const nombreContacto = (id: string | null) =>
    id ? db.contactos.find((c) => c.id === id)?.nombreCompleto ?? 'Contacto' : null;

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !form.titulo.trim()) return;
    try {
      await crearTarea(workspaceId, {
        titulo: form.titulo.trim(), descripcion: form.descripcion.trim(),
        contactoId: form.contactoId || null, prioridad: form.prioridad,
        asignadoNombre: form.asignadoNombre.trim(),
        fechaVencimiento: form.fechaVencimiento || null,
      });
      notificar('exito', 'Tarea creada.');
      setMostrarCrear(false);
      setForm(VACIO_TAREA);
      await recargar();
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo crear la tarea.');
    }
  };

  const cambiarEstado = async (tarea: Tarea, estado: string) => {
    try {
      await actualizarTarea(tarea.id, { estado });
      notificar('exito', `Tarea marcada como ${estado}.`);
      await recargar();
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo actualizar.');
    }
  };

  const vencidas = tareas.filter((t) => t.estado !== 'completada' && t.fechaVencimiento && new Date(t.fechaVencimiento).getTime() < Date.now()).length;

  if (!workspaceId) {
    return <Vacio titulo="Tareas disponibles en modo Supabase" texto="Inicia sesión para gestionar el centro de tareas de tu workspace." />;
  }

  return (
    <div className="module">
      <div className="module-toolbar">
        <p className="muted small">{tareas.filter((t) => t.estado === 'pendiente').length} pendientes · {vencidas} vencidas</p>
        <button type="button" className="btn btn-primary" onClick={() => setMostrarCrear(true)}>+ Nueva tarea</button>
      </div>
      {cargando ? (
        <p className="muted">Cargando tareas…</p>
      ) : tareas.length === 0 ? (
        <Vacio titulo="Sin tareas" texto="Crea seguimientos comerciales y recordatorios aquí." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Tarea</th><th>Prioridad</th><th>Contacto</th><th>Vence</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {tareas.map((t) => {
                const contacto = nombreContacto(t.contactoId);
                const vencida = t.estado !== 'completada' && t.fechaVencimiento && new Date(t.fechaVencimiento).getTime() < Date.now();
                return (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.titulo}</strong>
                      {t.descripcion && <span className="muted block small">{t.descripcion}</span>}
                      {t.asignadoNombre && <span className="muted block small">Responsable: {t.asignadoNombre}</span>}
                    </td>
                    <td><Badge tono={tonoPrioridad(t.prioridad)}>{t.prioridad}</Badge></td>
                    <td>{contacto ?? '—'}</td>
                    <td>{t.fechaVencimiento ? formatearFecha(t.fechaVencimiento) : 'Sin fecha'}{vencida && <Badge tono="rojo">Vencida</Badge>}</td>
                    <td>
                      <select className="input input-sm" value={t.estado} onChange={(e) => void cambiarEstado(t, e.target.value)} aria-label={`Estado de ${t.titulo}`}>
                        <option value="pendiente">Pendiente</option>
                        <option value="en_progreso">En progreso</option>
                        <option value="completada">Completada</option>
                        <option value="cancelada">Cancelada</option>
                      </select>
                    </td>
                    <td>{tipoFecha(t.fechaCreacion)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {mostrarCrear && (
        <Modal titulo="Nueva tarea" onCerrar={() => setMostrarCrear(false)}>
          <form onSubmit={(e) => void crear(e)} className="form">
            <Campo etiqueta="Título" obligatorio>
              <input className="input" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required autoFocus />
            </Campo>
            <Campo etiqueta="Descripción">
              <textarea className="input" rows={3} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
            </Campo>
            <div className="form-row">
              <Campo etiqueta="Contacto asociado">
                <select className="input" value={form.contactoId} onChange={(e) => setForm({ ...form, contactoId: e.target.value })}>
                  <option value="">Sin contacto</option>
                  {db.contactos.map((c) => <option key={c.id} value={c.id}>{c.nombreCompleto} · {c.empresa}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Prioridad">
                <select className="input" value={form.prioridad} onChange={(e) => setForm({ ...form, prioridad: e.target.value })}>
                  <option value="baja">Baja</option>
                  <option value="media">Media</option>
                  <option value="alta">Alta</option>
                </select>
              </Campo>
            </div>
            <div className="form-row">
              <Campo etiqueta="Responsable">
                <input className="input" value={form.asignadoNombre} onChange={(e) => setForm({ ...form, asignadoNombre: e.target.value })} placeholder="Nombre del responsable" />
              </Campo>
              <Campo etiqueta="Fecha de vencimiento">
                <input className="input" type="date" value={form.fechaVencimiento} onChange={(e) => setForm({ ...form, fechaVencimiento: e.target.value })} />
              </Campo>
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setMostrarCrear(false)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Crear tarea</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function tipoFecha(iso: string): string {
  return formatearFecha(iso);
}

const VACIO_AGENTE: Omit<Agente, 'id' | 'version'> = {
  nombre: '', descripcion: '', objetivo: '', instrucciones: '', proveedor: 'local', modelo: '',
  herramientas: [], canales: [], baseConocimientoId: null, limitePasos: 5,
  presupuestoMensual: null, reglasEscalamiento: '', estado: 'borrador',
};

const PROVEEDORES = ['local', 'openrouter', 'openai', 'anthropic', 'meta'];

export function AgentsModule({ workspaceId, modo, notificar }: PropsBase) {
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [ejecuciones, setEjecuciones] = useState<EjecucionAgente[]>([]);
  const [bases, setBases] = useState<BaseKb[]>([]);
  const [editando, setEditando] = useState<Agente | null>(null);
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [form, setForm] = useState(VACIO_AGENTE);
  const [herramientasTexto, setHerramientasTexto] = useState('');
  const [canalesTexto, setCanalesTexto] = useState('');
  const [probando, setProbando] = useState<string | null>(null);
  const [resultadoPrueba, setResultadoPrueba] = useState<string | null>(null);
  const { cargando, setCargando } = useRefresco(workspaceId);

  const recargar = useCallback(async () => {
    if (!workspaceId) { setCargando(false); return; }
    try {
      const [lista, runs, kbs] = await Promise.all([
        listarAgentes(workspaceId),
        listarEjecuciones(workspaceId),
        listarBasesKb(workspaceId).catch(() => [] as BaseKb[]),
      ]);
      setAgentes(lista);
      setEjecuciones(runs);
      setBases(kbs);
    } catch (e) {
      notificar('error', e instanceof Error ? e.message : 'No se pudieron leer los agentes.');
    } finally {
      setCargando(false);
    }
  }, [workspaceId, notificar, setCargando]);

  useEffect(() => { void recargar(); }, [recargar]);

  const abrirEdicion = (a: Agente) => {
    setEditando(a);
    setForm({
      nombre: a.nombre, descripcion: a.descripcion, objetivo: a.objetivo, instrucciones: a.instrucciones,
      proveedor: a.proveedor, modelo: a.modelo, herramientas: a.herramientas, canales: a.canales,
      baseConocimientoId: a.baseConocimientoId, limitePasos: a.limitePasos,
      presupuestoMensual: a.presupuestoMensual, reglasEscalamiento: a.reglasEscalamiento, estado: a.estado,
    });
    setHerramientasTexto(a.herramientas.join(', '));
    setCanalesTexto(a.canales.join(', '));
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !form.nombre.trim()) return;
    try {
      await guardarAgente(workspaceId, {
        ...(editando ? { id: editando.id, version: editando.version } : {}),
        ...form,
        herramientas: herramientasTexto.split(',').map((t) => t.trim()).filter(Boolean),
        canales: canalesTexto.split(',').map((t) => t.trim()).filter(Boolean),
      });
      notificar('exito', editando ? 'Agente actualizado (nueva versión).' : 'Agente creado.');
      setEditando(null);
      setMostrarCrear(false);
      await recargar();
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo guardar el agente.');
    }
  };

  const probarClasificacion = async (agente: Agente) => {
    setProbando(agente.id);
    setResultadoPrueba(null);
    try {
      const token = await tokenDeSesion();
      const resp = await fetch('/api/agents/classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ mensaje: 'Hola, quiero una cotización para 20 licencias, ¿me pueden ayudar hoy?' }),
      });
      const datos = (await resp.json().catch(() => null)) as { data?: { categoria?: string; resumen?: string; fuente?: string }; error?: string } | null;
      if (!resp.ok || !datos?.data) throw new Error(datos?.error || `HTTP ${resp.status}`);
      setResultadoPrueba(`${agente.nombre}: categoría «${datos.data.categoria}» (fuente: ${datos.data.fuente}). Resumen: ${datos.data.resumen}`);
      notificar('exito', 'Prueba de clasificación completada.');
    } catch (err) {
      setResultadoPrueba(`Sin servidor en este origen o error: ${err instanceof Error ? err.message : 'error'}. En Vercel responde el clasificador (IA si hay clave; si no, reglas locales).`);
    } finally {
      setProbando(null);
    }
  };

  if (!workspaceId) {
    return <Vacio titulo="AI Agent Studio en modo Supabase" texto="Inicia sesión para crear y probar agentes de tu workspace." />;
  }

  const formulario = (
    <form onSubmit={(e) => void guardar(e)} className="form">
      <Campo etiqueta="Nombre del agente" obligatorio>
        <input className="input" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required autoFocus />
      </Campo>
      <Campo etiqueta="Descripción">
        <input className="input" value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
      </Campo>
      <Campo etiqueta="Objetivo">
        <input className="input" value={form.objetivo} onChange={(e) => setForm({ ...form, objetivo: e.target.value })} />
      </Campo>
      <Campo etiqueta="Instrucciones (system prompt)">
        <textarea className="input" rows={4} value={form.instrucciones} onChange={(e) => setForm({ ...form, instrucciones: e.target.value })} />
      </Campo>
      <div className="form-row">
        <Campo etiqueta="Proveedor">
          <select className="input" value={form.proveedor} onChange={(e) => setForm({ ...form, proveedor: e.target.value })}>
            {PROVEEDORES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Modelo">
          <input className="input" value={form.modelo} onChange={(e) => setForm({ ...form, modelo: e.target.value })} placeholder="Vacío = defecto del proveedor" />
        </Campo>
      </div>
      <div className="form-row">
        <Campo etiqueta="Herramientas (separadas por comas)">
          <input className="input" value={herramientasTexto} onChange={(e) => setHerramientasTexto(e.target.value)} placeholder="crm_resumen, crm_buscar_contactos" />
        </Campo>
        <Campo etiqueta="Canales (separados por comas)">
          <input className="input" value={canalesTexto} onChange={(e) => setCanalesTexto(e.target.value)} placeholder="WhatsApp, Página web" />
        </Campo>
      </div>
      <div className="form-row">
        <Campo etiqueta="Base de conocimiento">
          <select className="input" value={form.baseConocimientoId ?? ''} onChange={(e) => setForm({ ...form, baseConocimientoId: e.target.value || null })}>
            <option value="">Ninguna</option>
            {bases.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Límite de pasos">
          <input className="input" type="number" min={1} max={25} value={form.limitePasos} onChange={(e) => setForm({ ...form, limitePasos: Number(e.target.value) || 5 })} />
        </Campo>
      </div>
      <div className="form-row">
        <Campo etiqueta="Presupuesto mensual (USD, opcional)">
          <input className="input" type="number" min={0} step="0.01" value={form.presupuestoMensual ?? ''} onChange={(e) => setForm({ ...form, presupuestoMensual: e.target.value === '' ? null : Number(e.target.value) })} />
        </Campo>
        <Campo etiqueta="Estado">
          <select className="input" value={form.estado} onChange={(e) => setForm({ ...form, estado: e.target.value })}>
            <option value="borrador">Borrador</option>
            <option value="activo">Activo</option>
            <option value="inactivo">Inactivo</option>
          </select>
        </Campo>
      </div>
      <Campo etiqueta="Reglas de escalamiento">
        <textarea className="input" rows={2} value={form.reglasEscalamiento} onChange={(e) => setForm({ ...form, reglasEscalamiento: e.target.value })} />
      </Campo>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={() => { setEditando(null); setMostrarCrear(false); }}>Cancelar</button>
        <button type="submit" className="btn btn-primary">{editando ? 'Guardar (nueva versión)' : 'Crear agente'}</button>
      </div>
    </form>
  );

  return (
    <div className="module">
      <div className="module-toolbar module-toolbar-end">
        <button type="button" className="btn btn-primary" onClick={() => { setForm(VACIO_AGENTE); setHerramientasTexto(''); setCanalesTexto(''); setMostrarCrear(true); }}>
          + Nuevo agente
        </button>
      </div>

      {cargando ? (
        <p className="muted">Cargando agentes…</p>
      ) : agentes.length === 0 ? (
        <Vacio titulo="Sin agentes" texto="Crea tu primer agente (recepción, ventas, soporte, clasificador, seguimiento, analista u orquestador)." />
      ) : (
        <div className="cards-grid">
          {agentes.map((a) => (
            <article key={a.id} className="panel integration-card">
              <header className="integration-head">
                <span className="avatar avatar-md" aria-hidden="true">{a.nombre.slice(0, 1).toUpperCase()}</span>
                <div>
                  <h2>{a.nombre}</h2>
                  <p className="muted small">{a.descripcion || 'Sin descripción'}</p>
                </div>
                <span className="integration-pill">
                  <Badge tono={a.estado === 'activo' ? 'verde' : a.estado === 'inactivo' ? 'gris' : 'ambar'}>{a.estado}</Badge>
                </span>
              </header>
              <p className="small">{a.objetivo || 'Sin objetivo definido.'}</p>
              <p className="small muted">
                {a.proveedor}{a.modelo ? ` · ${a.modelo}` : ''} · v{a.version} · pasos máx {a.limitePasos}
                {a.presupuestoMensual !== null ? ` · $${a.presupuestoMensual}/mes` : ''}
              </p>
              {a.herramientas.length > 0 && (
                <p className="tags">{a.herramientas.map((h) => <code key={h} className="tag env-name">{h}</code>)}</p>
              )}
              {a.canales.length > 0 && (
                <p className="tags">{a.canales.map((c) => <span key={c} className="tag">{c}</span>)}</p>
              )}
              <div className="row-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => abrirEdicion(a)}>Editar</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={probando === a.id} onClick={() => void probarClasificacion(a)}>
                  {probando === a.id ? 'Probando…' : 'Probar clasificación'}
                </button>
              </div>
              {a.reglasEscalamiento && <p className="muted small">Escalamiento: {a.reglasEscalamiento}</p>}
            </article>
          ))}
        </div>
      )}

      {resultadoPrueba && (
        <div className="alert-inline alert-inline-info" role="status">{resultadoPrueba}</div>
      )}

      <section className="panel">
        <div className="panel-header"><h2>Registro de ejecuciones</h2></div>
        {ejecuciones.length === 0 ? (
          <p className="muted small">Todavía no hay ejecuciones registradas. Se llenará con el uso del chatbot y del clasificador.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Fecha</th><th>Evento</th><th>Proveedor · Modelo</th><th>Estado</th><th>Tokens</th><th>Costo reportado</th></tr></thead>
              <tbody>
                {ejecuciones.map((e) => (
                  <tr key={e.id}>
                    <td>{formatearFechaHora(e.fecha)}</td>
                    <td>{e.evento}</td>
                    <td>{e.proveedor} · {e.modelo}</td>
                    <td><Badge tono={e.estado === 'ok' ? 'verde' : e.estado === 'local' ? 'gris' : 'rojo'}>{e.estado}</Badge></td>
                    <td>{e.tokensEntrada ?? '—'} / {e.tokensSalida ?? '—'}</td>
                    <td>{e.costoReportado !== null ? `$${e.costoReportado}` : 'no reportado'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">Modo: {modo === 'supabase' ? 'Supabase' : 'local'}.</p>
      </section>

      {(mostrarCrear || editando) && (
        <Modal titulo={editando ? `Editar agente · v${editando.version}` : 'Nuevo agente'} onCerrar={() => { setMostrarCrear(false); setEditando(null); }} ancho="amplio">
          {formulario}
        </Modal>
      )}
    </div>
  );
}

export function KnowledgeModule({ workspaceId, modo, notificar }: PropsBase) {
  const [bases, setBases] = useState<BaseKb[]>([]);
  const [docs, setDocs] = useState<DocumentoKb[]>([]);
  const [seleccionada, setSeleccionada] = useState<string>('');
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [form, setForm] = useState({ titulo: '', tipo: 'texto', contenido: '', fuente: '' });
  const [leyendo, setLeyendo] = useState<DocumentoKb | null>(null);
  const { cargando, setCargando } = useRefresco(workspaceId);

  const recargar = useCallback(async () => {
    if (!workspaceId) { setCargando(false); return; }
    try {
      const [kbList, docList] = await Promise.all([listarBasesKb(workspaceId), listarDocumentosKb(workspaceId)]);
      setBases(kbList);
      setDocs(docList);
      if (kbList.length > 0 && !seleccionada) setSeleccionada(kbList[0].id);
    } catch (e) {
      notificar('error', e instanceof Error ? e.message : 'No se pudo leer la base de conocimiento.');
    } finally {
      setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, notificar, setCargando]);

  useEffect(() => { void recargar(); }, [recargar]);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId || !seleccionada || !form.titulo.trim() || !form.contenido.trim()) return;
    try {
      await crearDocumentoKb(workspaceId, seleccionada, {
        titulo: form.titulo.trim(), tipo: form.tipo, contenido: form.contenido, fuente: form.fuente.trim(),
      });
      notificar('exito', 'Documento agregado y fragmentado para consultas del chatbot.');
      setMostrarCrear(false);
      setForm({ titulo: '', tipo: 'texto', contenido: '', fuente: '' });
      await recargar();
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo guardar el documento.');
    }
  };

  if (!workspaceId) {
    return <Vacio titulo="Knowledge Hub en modo Supabase" texto="Inicia sesión para gestionar la base de conocimiento de tu workspace." />;
  }

  return (
    <div className="module">
      <div className="row-actions" style={{ alignItems: 'center' }}>
        <select className="input" style={{ maxWidth: 360 }} value={seleccionada} onChange={(e) => setSeleccionada(e.target.value)} aria-label="Base de conocimiento">
          {bases.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
        <button type="button" className="btn btn-primary" onClick={() => setMostrarCrear(true)} disabled={!seleccionada}>
          + Agregar documento
        </button>
      </div>
      {bases.length > 0 && <p className="muted small">{bases.find((b) => b.id === seleccionada)?.descripcion || ''}</p>}

      {cargando ? (
        <p className="muted">Cargando documentos…</p>
      ) : docs.filter((d) => d.baseId === seleccionada).length === 0 ? (
        <Vacio titulo="Sin documentos en esta base" texto="Agrega catálogos, políticas o preguntas frecuentes en texto. El chatbot los consultará por fragmentos." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Documento</th><th>Tipo</th><th>Fuente</th><th>Fecha</th><th /></tr></thead>
            <tbody>
              {docs.filter((d) => d.baseId === seleccionada).map((d) => (
                <tr key={d.id}>
                  <td><strong>{d.titulo}</strong></td>
                  <td><Badge tono="azul">{d.tipo}</Badge></td>
                  <td>{d.fuente || '—'}</td>
                  <td>{formatearFecha(d.fechaCreacion)}</td>
                  <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setLeyendo(d)}>Leer</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Los documentos se fragmentan por párrafos y el chatbot recupera los fragmentos que coinciden con la pregunta.
        Generación de embeddings: la columna vectorial está lista; se activa al configurar un proveedor de embeddings.
      </p>

      {mostrarCrear && (
        <Modal titulo="Agregar documento" onCerrar={() => setMostrarCrear(false)} ancho="amplio">
          <form onSubmit={(e) => void guardar(e)} className="form">
            <Campo etiqueta="Título" obligatorio>
              <input className="input" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required autoFocus />
            </Campo>
            <div className="form-row">
              <Campo etiqueta="Tipo">
                <select className="input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                  <option value="texto">Texto</option>
                  <option value="faq">Preguntas frecuentes</option>
                  <option value="enlace">Enlace</option>
                  <option value="pdf">PDF (pega el texto extraído)</option>
                </select>
              </Campo>
              <Campo etiqueta="Fuente (opcional)">
                <input className="input" value={form.fuente} onChange={(e) => setForm({ ...form, fuente: e.target.value })} placeholder="Manual, catálogo…" />
              </Campo>
            </div>
            <Campo etiqueta="Contenido" obligatorio>
              <textarea className="input" rows={8} value={form.contenido} onChange={(e) => setForm({ ...form, contenido: e.target.value })} required placeholder="Pega párrafos; cada bloque se guarda como fragmento consultable." />
            </Campo>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setMostrarCrear(false)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Agregar documento</button>
            </div>
          </form>
        </Modal>
      )}

      {leyendo && (
        <Modal titulo={leyendo.titulo} descripcion={`${leyendo.tipo} · ${formatearFecha(leyendo.fechaCreacion)}`} onCerrar={() => setLeyendo(null)} ancho="amplio">
          <p className="kb-text">{leyendo.contenido}</p>
        </Modal>
      )}
      <p className="muted small">Modo: {modo === 'supabase' ? 'Supabase' : 'local'}.</p>
    </div>
  );
}

export function AutomationsModule({ workspaceId, modo, notificar }: PropsBase) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const { cargando, setCargando } = useRefresco(workspaceId);
  const [descargando, setDescargando] = useState(false);

  const recargar = useCallback(async () => {
    if (!workspaceId) { setCargando(false); return; }
    try {
      setWorkflows(await listarWorkflows(workspaceId));
    } catch (e) {
      notificar('error', e instanceof Error ? e.message : 'No se pudieron leer las automatizaciones.');
    } finally {
      setCargando(false);
    }
  }, [workspaceId, notificar, setCargando]);

  useEffect(() => { void recargar(); }, [recargar]);

  const alternar = async (w: Workflow) => {
    try {
      await alternarWorkflow(w.id, w.estado !== 'activo');
      notificar('exito', w.estado === 'activo' ? 'Automatización desactivada.' : 'Automatización activada.');
      await recargar();
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  };

  const descargarPlantilla = async () => {
    setDescargando(true);
    try {
      const resp = await fetch('/integrations/n8n/ejemplo-workflow.json');
      if (!resp.ok) throw new Error('Plantilla no disponible en este origen.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nexo-workflow-ejemplo.json';
      a.click();
      URL.revokeObjectURL(url);
      notificar('exito', 'Plantilla descargada: impórtala en n8n (Workflows → Import).');
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo descargar la plantilla.');
    } finally {
      setDescargando(false);
    }
  };

  if (!workspaceId) {
    return <Vacio titulo="Automation Center en modo Supabase" texto="Inicia sesión para ver y activar tus flujos de n8n." />;
  }

  return (
    <div className="module">
      <div className="simulated-note" role="note">
        <strong>Responsable único de envío:</strong> el backend de Nexo CRM (webhooks propios)
        o n8n — nunca ambos para el mismo canal/bot. Los workflows de ejemplo están <strong>inactivos</strong>
        hasta que los conectes a tu instancia.
      </div>
      <div className="module-toolbar module-toolbar-end">
        <button type="button" className="btn btn-secondary" onClick={() => void descargarPlantilla()} disabled={descargando}>
          {descargando ? 'Descargando…' : 'Descargar plantilla n8n (JSON)'}
        </button>
      </div>
      {cargando ? (
        <p className="muted">Cargando automatizaciones…</p>
      ) : workflows.length === 0 ? (
        <Vacio titulo="Sin automatizaciones" texto="Los tres flujos de ejemplo se crean con tu workspace demo." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Workflow</th><th>Disparador</th><th>Estado</th><th>Última actividad</th><th /></tr></thead>
            <tbody>
              {workflows.map((w) => (
                <tr key={w.id}>
                  <td>
                    <strong>{w.nombre}</strong>
                    <span className="muted block small">{w.descripcion || 'Sin descripción'}</span>
                    {w.ultimoError && <span className="small" style={{ color: 'var(--rojo)' }}>Error: {w.ultimoError}</span>}
                  </td>
                  <td><code className="env-name">{w.disparador || '—'}</code></td>
                  <td><Badge tono={w.estado === 'activo' ? 'verde' : w.estado === 'error' ? 'rojo' : 'gris'}>{w.estado}</Badge></td>
                  <td>{w.ultimaEjecucion ? formatearFechaHora(w.ultimaEjecucion) : 'Sin ejecuciones en el CRM'}</td>
                  <td>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void alternar(w)}>
                      {w.estado === 'activo' ? 'Desactivar' : 'Activar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <section className="panel">
        <h2>Construcción manual (nodo por nodo)</h2>
        <ol className="steps-list">
          <li><strong>Clasificador:</strong> Webhook (POST) → Set (normaliza campos) → HTTP Request a <code>/api/agents/classify</code> con tu clave → IF por <code>categoria</code> → HTTP Request a <code>/api/v1/conversaciones/:id</code> (PATCH etiquetas/resumen).</li>
          <li><strong>Atención inteligente:</strong> Webhook → Clasificador → búsqueda en Knowledge Hub → generación con permisos → <code>/api/channels/send</code> o escalamiento ( PATCH modoControl = humano ).</li>
          <li><strong>Seguimiento comercial:</strong> Schedule (diario) → GET <code>/api/v1/oportunidades</code> → Filter por fecha/etapa → POST <code>/api/v1/tareas</code> al responsable.</li>
        </ol>
        <p className="muted small">Todos los flujos usan eventos con id único; el webhook de Telegram/Meta ya deduplica por id_externo en el CRM.</p>
      </section>
      <p className="muted small">Modo: {modo === 'supabase' ? 'Supabase' : 'local'}.</p>
    </div>
  );
}

export function AnalyticsModule({ db, workspaceId, modo }: PropsBase & { db: CRMDatabase }) {
  const [ejecuciones, setEjecuciones] = useState<EjecucionAgente[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!workspaceId) { setCargando(false); return; }
    let vivo = true;
    void listarEjecuciones(workspaceId, 200)
      .then((runs) => { if (vivo) setEjecuciones(runs); })
      .catch(() => { if (vivo) setEjecuciones([]); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [workspaceId]);

  const analitica = useMemo(() => {
    const mensajesAgente = db.conversaciones.reduce(
      (s, c) => s + c.mensajes.filter((m) => m.remitente === 'agente' && m.origen !== 'ia').length, 0);
    const mensajesIa = db.conversaciones.reduce(
      (s, c) => s + c.mensajes.filter((m) => m.origen === 'ia').length, 0);
    let sumaRespuesta = 0;
    let cuentaRespuesta = 0;
    let sumaResolucion = 0;
    let cuentaResolucion = 0;
    for (const conv of db.conversaciones) {
      const delContacto = [...conv.mensajes].filter((m) => m.remitente === 'contacto').sort((a, b) => a.fechaHora.localeCompare(b.fechaHora));
      const delAgente = [...conv.mensajes].filter((m) => m.remitente === 'agente').sort((a, b) => a.fechaHora.localeCompare(b.fechaHora));
      if (delContacto.length > 0 && delAgente.length > 0) {
        const primeroContacto = new Date(delContacto[0].fechaHora).getTime();
        const primeraRespuesta = delAgente.find((m) => new Date(m.fechaHora).getTime() >= primeroContacto);
        if (primeraRespuesta) {
          sumaRespuesta += new Date(primeraRespuesta.fechaHora).getTime() - primeroContacto;
          cuentaRespuesta += 1;
        }
      }
      if (conv.estado === 'resuelta' && delContacto.length > 0) {
        const inicio = new Date(delContacto[0].fechaHora).getTime();
        const fin = new Date(conv.fechaUltimoMensaje).getTime();
        if (fin >= inicio) {
          sumaResolucion += fin - inicio;
          cuentaResolucion += 1;
        }
      }
    }
    const formatoDuracion = (ms: number) => {
      if (!Number.isFinite(ms)) return 'sin datos';
      const minutos = Math.round(ms / 60000);
      if (minutos < 60) return `${minutos} min`;
      const horas = (minutos / 60);
      return horas < 48 ? `${horas.toFixed(1)} h` : `${(horas / 24).toFixed(1)} días`;
    };
    const tokensIn = ejecuciones.reduce((s, e) => s + (e.tokensEntrada ?? 0), 0);
    const tokensOut = ejecuciones.reduce((s, e) => s + (e.tokensSalida ?? 0), 0);
    const costoReportado = ejecuciones.reduce((s, e) => s + (e.costoReportado ?? 0), 0);
    const costoConocido = ejecuciones.some((e) => e.costoReportado !== null);
    return {
      mensajesAgente, mensajesIa,
      tiempoRespuesta: cuentaRespuesta > 0 ? formatoDuracion(sumaRespuesta / cuentaRespuesta) : 'sin datos',
      tiempoResolucion: cuentaResolucion > 0 ? formatoDuracion(sumaResolucion / cuentaResolucion) : 'sin datos',
      tokensIn, tokensOut, costoReportado, costoConocido,
      ejecucionesOk: ejecuciones.filter((e) => e.estado === 'ok').length,
      ejecucionesError: ejecuciones.filter((e) => e.estado === 'error').length,
      ejecucionesLocal: ejecuciones.filter((e) => e.estado === 'local').length,
      totalRuns: ejecuciones.length,
    };
  }, [db, ejecuciones]);

  const tarjetas = [
    { titulo: 'Mensajes de humanos', valor: String(analitica.mensajesAgente), detalle: 'Respuestas del equipo en la bandeja' },
    { titulo: 'Mensajes de IA', valor: String(analitica.mensajesIa), detalle: 'Enviados por agentes (origen ia)' },
    { titulo: 'Tiempo 1ª respuesta (prom.)', valor: analitica.tiempoRespuesta, detalle: 'Calculado de tus conversaciones' },
    { titulo: 'Tiempo de resolución (prom.)', valor: analitica.tiempoResolucion, detalle: 'Solo conversaciones resueltas' },
    { titulo: 'Tokens usados', valor: `${analitica.tokensIn + analitica.tokensOut}`, detalle: `Entrada ${analitica.tokensIn} · Salida ${analitica.tokensOut} (reportados)` },
    { titulo: 'Costo IA', valor: analitica.costoConocido ? formatearMoneda(analitica.costoReportado) : 'No reportado', detalle: 'Estimado solo si el proveedor lo informa' },
    { titulo: 'Ejecuciones IA ok', valor: String(analitica.ejecucionesOk), detalle: `${analitica.ejecucionesLocal} locales · ${analitica.ejecucionesError} errores` },
    { titulo: 'Casos escalados', valor: String(db.conversaciones.filter((c) => c.modoControl === 'humano').length), detalle: 'Conversaciones en control humano ahora' },
  ];

  return (
    <div className="module">
      <div className="simulated-note" role="note">
        <strong>Sin datos inventados.</strong> Los tiempos se calculan de tus mensajes reales.
        Los costos solo aparecen si el proveedor los reporta (se identifican como reportados/estimados).
      </div>
      <section className="stats-grid" aria-label="Indicadores de analítica">
        {tarjetas.map((t) => (
          <article key={t.titulo} className="stat-card stat-azul">
            <p className="stat-title">{t.titulo}</p>
            <p className="stat-value">{cargando && t.titulo.startsWith('Tokens') ? '…' : t.valor}</p>
            <p className="stat-detail">{t.detalle}</p>
          </article>
        ))}
      </section>
      <p className="muted small">
        Oportunidades por etapa: {db.oportunidades.length === 0 ? 'sin datos' : `${db.oportunidades.length} registradas en total`}.
        Modo: {modo === 'supabase' ? 'Supabase' : 'local'}.
      </p>
    </div>
  );
}

export function TeamModule({ workspaceId, modo, notificar }: PropsBase) {
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  const [cargando, setCargando] = useState(true);
  const [nuevoCorreo, setNuevoCorreo] = useState('');
  const [nuevoRol, setNuevoRol] = useState('operador');

  const recargar = useCallback(async () => {
    if (!workspaceId) { setCargando(false); return; }
    try {
      setMiembros(await listarMiembros(workspaceId));
    } catch (e) {
      notificar('error', e instanceof Error ? e.message : 'No se pudo leer el equipo.');
    } finally {
      setCargando(false);
    }
  }, [workspaceId, notificar]);

  useEffect(() => { void recargar(); }, [recargar]);

  const invitar = async (e: React.FormEvent) => {
    e.preventDefault();
    // La invitación real por correo requiere que la persona exista en Auth.
    // Aquí dejamos el flujo guiado: la persona se registra con ese correo y,
    // al entrar, quedará lista para ser agregada por un administrador.
    notificar(
      'exito',
      `Indícale a ${nuevoCorreo || 'la persona'} que cree su cuenta con ese correo; luego un administrador podrá asignarle el rol «${nuevoRol}» en este workspace.`,
    );
    setNuevoCorreo('');
  };

  if (!workspaceId) {
    return <Vacio titulo="Equipo en modo Supabase" texto="Inicia sesión para ver los miembros de tu workspace." />;
  }

  return (
    <div className="module">
      <section className="panel">
        <div className="panel-header"><h2>Miembros del workspace</h2></div>
        {cargando ? (
          <p className="muted">Cargando equipo…</p>
        ) : miembros.length === 0 ? (
          <p className="muted small">Todavía no hay miembros visibles con tu sesión.</p>
        ) : (
          <ul className="mini-list">
            {miembros.map((m) => (
              <li key={m.id}>
                <span><code className="env-name">{m.userId.slice(0, 8)}…</code></span>
                <Badge tono="turquesa">{m.rol}</Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">Roles: propietario, administrador, supervisor, operador y analista. La segmentación fina por rol se reforzará con políticas por rol en la siguiente iteración.</p>
      </section>

      <section className="panel">
        <h2>Invitar a una persona</h2>
        <form onSubmit={(e) => void invitar(e)} className="form">
          <div className="form-row">
            <Campo etiqueta="Correo de la persona">
              <input className="input" type="email" value={nuevoCorreo} onChange={(e) => setNuevoCorreo(e.target.value)} required placeholder="persona@empresa.com" />
            </Campo>
            <Campo etiqueta="Rol inicial">
              <select className="input" value={nuevoRol} onChange={(e) => setNuevoRol(e.target.value)}>
                <option value="operador">Operador</option>
                <option value="analista">Analista</option>
                <option value="supervisor">Supervisor</option>
                <option value="administrador">Administrador</option>
              </select>
            </Campo>
          </div>
          <button type="submit" className="btn btn-secondary">Preparar invitación</button>
        </form>
        <p className="muted small">Modo: {modo === 'supabase' ? 'Supabase' : 'local'}.</p>
      </section>
    </div>
  );
}

export function SettingsModule({ workspaceId, modo, notificar, usuarioEmail }: PropsBase & { usuarioEmail?: string }) {
  const [datos, setDatos] = useState({ nombre: '', empresa: '' });
  const [guardando, setGuardando] = useState(false);
  const [cargandoWs, setCargandoWs] = useState(true);

  useEffect(() => {
    if (!workspaceId) { setCargandoWs(false); return; }
    let vivo = true;
    void obtenerWorkspace(workspaceId)
      .then((ws) => { if (vivo && ws) setDatos(ws); })
      .catch(() => undefined)
      .finally(() => { if (vivo) setCargandoWs(false); });
    return () => { vivo = false; };
  }, [workspaceId]);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    setGuardando(true);
    try {
      await actualizarWorkspace(workspaceId, datos);
      notificar('exito', 'Configuración guardada.');
    } catch (err) {
      notificar('error', err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="module">
      <section className="panel">
        <div className="panel-header"><h2>Espacio de trabajo</h2></div>
        {!workspaceId ? (
          <p className="muted small">Inicia sesión para configurar tu workspace.</p>
        ) : cargandoWs ? (
          <p className="muted small">Cargando…</p>
        ) : (
          <form onSubmit={(e) => void guardar(e)} className="form">
            <Campo etiqueta="Nombre del workspace">
              <input className="input" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} />
            </Campo>
            <Campo etiqueta="Empresa">
              <input className="input" value={datos.empresa} onChange={(e) => setDatos({ ...datos, empresa: e.target.value })} />
            </Campo>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </form>
        )}
        <dl className="detail-list" style={{ marginTop: 16 }}>
          <div><dt>Sesión</dt><dd>{usuarioEmail ?? 'Sin sesión (modo local)'}</dd></div>
          <div><dt>Modo de datos</dt><dd>{modo === 'supabase' ? 'Supabase (PostgreSQL + RLS por workspace)' : 'LocalStorage (respaldo)'}</dd></div>
          <div><dt>Workspace</dt><dd>{workspaceId ?? '—'}</dd></div>
        </dl>
      </section>

      <section className="panel">
        <h2>Diagnóstico rápido</h2>
        <ul className="mini-list">
          <li><span>Base de datos Supabase</span><Badge tono={modo === 'supabase' ? 'verde' : 'gris'}>{modo === 'supabase' ? 'Conectada' : 'Local'}</Badge></li>
          <li><span>Autenticación</span><Badge tono={usuarioEmail ? 'verde' : 'ambar'}>{usuarioEmail ? 'Sesión activa' : 'Requiere login'}</Badge></li>
          <li><span>Credenciales de canales e IA</span><Badge tono="azul">Ver sección Integraciones / Agentes</Badge></li>
          <li><span>Clave API (CRM_API_KEY)</span><Badge tono="ambar">Defínela tú en Vercel, nunca aquí</Badge></li>
        </ul>
        <p className="muted small">
          Las claves privadas solo se configuran en Vercel → Settings → Environment Variables.
          Esta pantalla nunca las recibe ni las muestra.
        </p>
      </section>
    </div>
  );
}
