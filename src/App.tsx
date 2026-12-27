import { useState } from 'react';
import { useCRMStore } from './hooks/useCRMStore';
import { Dashboard, type Vista } from './modules/Dashboard';
import { Contacts } from './modules/Contacts';
import { Conversations } from './modules/Conversations';
import { Pipeline } from './modules/Pipeline';
import { Integrations } from './modules/Integrations';
import { Chatbot } from './modules/Chatbot';
import { AuthGate } from './modules/AuthGate';
import { tokenDeSesion } from './services/operationsApi';
import {
  AgentsModule,
  AnalyticsModule,
  AutomationsModule,
  CompaniesModule,
  KnowledgeModule,
  SettingsModule,
  TasksModule,
  TeamModule,
} from './modules/OperationsModules';

const MENU: { vista: Vista; etiqueta: string; icono: string }[] = [
  { vista: 'dashboard', etiqueta: 'Inicio', icono: '▦' },
  { vista: 'conversaciones', etiqueta: 'Bandeja de entrada', icono: '✉' },
  { vista: 'contactos', etiqueta: 'Contactos', icono: '◉' },
  { vista: 'empresas', etiqueta: 'Empresas', icono: '▣' },
  { vista: 'pipeline', etiqueta: 'Ventas y oportunidades', icono: '▤' },
  { vista: 'tareas', etiqueta: 'Tareas', icono: '☑' },
  { vista: 'agentes', etiqueta: 'Agentes de IA', icono: '✦' },
  { vista: 'conocimiento', etiqueta: 'Base de conocimiento', icono: '❖' },
  { vista: 'automatizaciones', etiqueta: 'Automatizaciones', icono: '⇄' },
  { vista: 'integraciones', etiqueta: 'Integraciones', icono: '⬡' },
  { vista: 'chatbot', etiqueta: 'Copiloto IA', icono: '◐' },
  { vista: 'analitica', etiqueta: 'Analítica', icono: '▥' },
  { vista: 'equipo', etiqueta: 'Equipo', icono: '☷' },
  { vista: 'configuracion', etiqueta: 'Configuración', icono: '⚙' },
];

const TITULOS: Record<Vista, { titulo: string; subtitulo: string }> = {
  dashboard: {
    titulo: 'Inicio',
    subtitulo: 'Panel ejecutivo calculado desde la base de datos de tu workspace.',
  },
  contactos: {
    titulo: 'Contactos',
    subtitulo: 'Registra, busca, filtra y consulta clientes y prospectos.',
  },
  empresas: {
    titulo: 'Empresas',
    subtitulo: 'Cuentas comerciales con sus contactos, historial y oportunidades.',
  },
  conversaciones: {
    titulo: 'Bandeja de entrada',
    subtitulo: 'Conversaciones omnicanal con control humano y asistencia de IA.',
  },
  pipeline: {
    titulo: 'Ventas y oportunidades',
    subtitulo: 'Tablero comercial: prospecto, contacto, calificación, cotización, negociación y cierre.',
  },
  tareas: {
    titulo: 'Tareas',
    subtitulo: 'Seguimientos y recordatorios comerciales del workspace.',
  },
  agentes: {
    titulo: 'Agentes de IA',
    subtitulo: 'AI Agent Studio: crea, prueba y activa agentes con límites y registro de ejecuciones.',
  },
  conocimiento: {
    titulo: 'Base de conocimiento',
    subtitulo: 'Knowledge Hub: documentos que los agentes consultan para responder.',
  },
  automatizaciones: {
    titulo: 'Automatizaciones',
    subtitulo: 'Centro de flujos con n8n: disparadores, estados y plantillas importables.',
  },
  integraciones: {
    titulo: 'Integraciones',
    subtitulo: 'Canales de mensajería, agentes de IA, MCP y API. Las credenciales viven solo en el servidor.',
  },
  chatbot: {
    titulo: 'Copiloto IA',
    subtitulo: 'Asistente interno que solo responde con los datos de este CRM.',
  },
  analitica: {
    titulo: 'Analítica',
    subtitulo: 'Tiempos, cargas de trabajo y consumo de IA calculados de tus registros reales.',
  },
  equipo: {
    titulo: 'Equipo',
    subtitulo: 'Miembros y roles de tu workspace.',
  },
  configuracion: {
    titulo: 'Configuración',
    subtitulo: 'Datos del workspace y diagnóstico de conectividad.',
  },
};

export default function App() {
  const store = useCRMStore();
  const { db } = store;
  const [vista, setVista] = useState<Vista>(() => {
    // El widget web abre el CRM con ?vista=chatbot incrustado.
    const inicial = new URLSearchParams(window.location.search).get('vista');
    return inicial === 'chatbot' || inicial === 'integraciones' ? inicial : 'dashboard';
  });
  const [focusContactoId, setFocusContactoId] = useState<string | null>(null);
  const [focusConversacionId, setFocusConversacionId] = useState<string | null>(null);

  const irAConversacion = (id: string) => {
    setFocusConversacionId(id);
    setVista('conversaciones');
  };

  const irAContacto = (id: string) => {
    setFocusContactoId(id);
    setVista('contactos');
  };

  if (store.requiereAuth) {
    return (
      <AuthGate
        onIniciar={store.iniciarSesion}
        onRegistrarse={store.registrarse}
      />
    );
  }

  if (store.cargando || !db) {
    return (
      <div className="loading-screen">
        <span className="brand-mark brand-mark-lg" aria-hidden="true">N</span>
        <h1>Nexo CRM</h1>
        <p>Cargando datos…</p>
        <p className="muted small">
          {store.modo === 'supabase'
            ? 'Conectando con Supabase.'
            : 'Leyendo el almacenamiento local de este navegador.'}
        </p>
      </div>
    );
  }

  const esSupabase = store.modo === 'supabase';
  const abiertas = db.conversaciones.filter((c) => c.estado === 'abierta').length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">N</span>
          <div>
            <strong>Nexo CRM</strong>
            <span className="brand-sub">Fase 011 · {esSupabase ? 'Supabase' : 'Local'}</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Módulos del CRM">
          {MENU.map((item) => (
            <button
              key={item.vista}
              type="button"
              className={`nav-item${vista === item.vista ? ' nav-item-active' : ''}`}
              onClick={() => setVista(item.vista)}
              aria-current={vista === item.vista ? 'page' : undefined}
            >
              <span className="nav-icon" aria-hidden="true">{item.icono}</span>
              <span className="nav-label">{item.etiqueta}</span>
              {item.vista === 'conversaciones' && abiertas > 0 && (
                <span className="nav-count" aria-label={`${abiertas} abiertas`}>{abiertas}</span>
              )}
            </button>
          ))}
        </nav>

        <p className="sidebar-demo">
          <span className="demo-dot" aria-hidden="true" />
          {esSupabase ? 'Base de datos en Supabase (demo)' : 'Modo demostración local'}
          <br />
          {esSupabase
            ? 'Los cambios se guardan en la nube y se comparten entre navegadores.'
            : 'Datos guardados solo en este navegador.'}
        </p>
        {store.usuario && (
          <div className="sidebar-user">
            <span className="muted small">{store.usuario.email}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm sidebar-logout"
              onClick={() => void store.cerrarSesion()}
            >
              Cerrar sesión
            </button>
          </div>
        )}
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div>
            <h1>{TITULOS[vista].titulo}</h1>
            <p>{TITULOS[vista].subtitulo}</p>
          </div>
          <span
            className="demo-pill"
            title={
              esSupabase
                ? 'Datos guardados en Supabase. Los canales de mensajería siguen siendo simulados.'
                : 'Esta versión no se conecta a ningún servicio externo; usa LocalStorage.'
            }
          >
            {esSupabase ? '● SUPABASE · Demo en la nube' : '● DEMO LOCAL · LocalStorage'}
          </span>
        </header>

        {store.advertencia && (
          <div className="alert alert-warning" role="alert">
            {store.advertencia}
          </div>
        )}

        <main className="content">
          {vista === 'dashboard' && (
            <Dashboard
              db={db}
              onCrearConversacion={(datos) => store.crearConversacion({ ...datos, prioridad: 'media' })}
              onAbrirConversacion={irAConversacion}
              onIrA={setVista}
            />
          )}
          {vista === 'contactos' && (
            <Contacts
              db={db}
              focusContactoId={focusContactoId}
              onCrear={store.crearContacto}
              onActualizar={store.actualizarContacto}
              onVerificarDuplicado={store.correoDuplicado}
              onAbrirConversacion={irAConversacion}
              onIrAPipeline={() => setVista('pipeline')}
            />
          )}
          {vista === 'empresas' && (
            <CompaniesModule
              db={db}
              workspaceId={store.workspaceId}
              modo={store.modo}
              notificar={store.notificarOperacion}
            />
          )}
          {vista === 'tareas' && (
            <TasksModule
              db={db}
              workspaceId={store.workspaceId}
              modo={store.modo}
              notificar={store.notificarOperacion}
            />
          )}
          {vista === 'agentes' && (
            <AgentsModule workspaceId={store.workspaceId} modo={store.modo} notificar={store.notificarOperacion} />
          )}
          {vista === 'conocimiento' && (
            <KnowledgeModule workspaceId={store.workspaceId} modo={store.modo} notificar={store.notificarOperacion} />
          )}
          {vista === 'automatizaciones' && (
            <AutomationsModule workspaceId={store.workspaceId} modo={store.modo} notificar={store.notificarOperacion} />
          )}
          {vista === 'analitica' && (
            <AnalyticsModule db={db} workspaceId={store.workspaceId} modo={store.modo} notificar={store.notificarOperacion} />
          )}
          {vista === 'equipo' && (
            <TeamModule workspaceId={store.workspaceId} modo={store.modo} notificar={store.notificarOperacion} />
          )}
          {vista === 'configuracion' && (
            <SettingsModule
              workspaceId={store.workspaceId}
              modo={store.modo}
              notificar={store.notificarOperacion}
              usuarioEmail={store.usuario?.email}
            />
          )}
          {vista === 'conversaciones' && (
            <Conversations
              db={db}
              focusConversacionId={focusConversacionId}
              onAgregarMensaje={store.agregarMensaje}
              onActualizarConversacion={store.actualizarConversacion}
              onCrearConversacion={store.crearConversacion}
              onVerContacto={irAContacto}
              onClasificar={async (conversacionId, mensaje) => {
                try {
                  const token = await tokenDeSesion();
                  const resp = await fetch('/api/agents/classify', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({ mensaje, conversacionId }),
                  });
                  const datos = (await resp.json().catch(() => null)) as {
                    data?: { categoria?: string; resumen?: string; fuente?: string };
                  } | null;
                  if (!resp.ok || !datos?.data?.categoria) return null;
                  return {
                    categoria: datos.data.categoria,
                    resumen: datos.data.resumen ?? '',
                    fuente: datos.data.fuente ?? 'local',
                  };
                } catch {
                  return null;
                }
              }}
              onSugerirBorrador={async (_conversacionId, pregunta) => {
                try {
                  const token = await tokenDeSesion();
                  const resp = await fetch('/api/chat', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({ mensaje: pregunta }),
                  });
                  const datos = (await resp.json().catch(() => null)) as { respuesta?: string } | null;
                  return datos?.respuesta ?? null;
                } catch {
                  return null;
                }
              }}
              onAgregarNota={async (conversacionId, contenido) => {
                if (!store.workspaceId) return false;
                try {
                  const { supabase: cliente } = await import('./services/supabaseClient');
                  if (!cliente) return false;
                  const { error } = await cliente.from('conversation_notes').insert({
                    workspace_id: store.workspaceId,
                    conversacion_id: conversacionId,
                    autor: store.usuario?.id ?? null,
                    autor_nombre: store.usuario?.email ?? 'Equipo',
                    contenido,
                  });
                  if (error) throw error;
                  store.notificarOperacion('exito', 'Nota privada agregada.');
                  return true;
                } catch (err) {
                  store.notificarOperacion('error', err instanceof Error ? err.message : 'No se pudo guardar la nota.');
                  return false;
                }
              }}
            />
          )}
          {vista === 'pipeline' && (
            <Pipeline
              db={db}
              onCrear={store.crearOportunidad}
              onActualizar={store.actualizarOportunidad}
              onCambiarEtapa={store.cambiarEtapaOportunidad}
            />
          )}
          {vista === 'integraciones' && (
            <Integrations
              onIrChatbot={() => setVista('chatbot')}
              workspaceId={store.workspaceId}
              onNotificar={store.notificarOperacion}
            />
          )}
          {vista === 'chatbot' && <Chatbot db={db} />}
        </main>

        <footer className="footer">
          Nexo CRM · Fase 011 — React + TypeScript + Vite + {esSupabase ? 'Supabase (PostgreSQL)' : 'LocalStorage'}
          {' · '}Datos ficticios de demostración · Canales de mensajería simulados.
        </footer>
      </div>

      {store.toast && (
        <div
          className={`toast toast-${store.toast.tipo}`}
          role={store.toast.tipo === 'error' ? 'alert' : 'status'}
        >
          <span>{store.toast.texto}</span>
          <button type="button" className="toast-close" onClick={store.cerrarToast} aria-label="Cerrar aviso">×</button>
        </div>
      )}
    </div>
  );
}
