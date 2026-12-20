import { useState } from 'react';
import { useCRMStore } from './hooks/useCRMStore';
import { Dashboard, type Vista } from './modules/Dashboard';
import { Contacts } from './modules/Contacts';
import { Conversations } from './modules/Conversations';
import { Pipeline } from './modules/Pipeline';
import { Integrations } from './modules/Integrations';
import { Chatbot } from './modules/Chatbot';

const MENU: { vista: Vista; etiqueta: string; icono: string }[] = [
  { vista: 'dashboard', etiqueta: 'Panel general', icono: '▦' },
  { vista: 'contactos', etiqueta: 'Contactos', icono: '◉' },
  { vista: 'conversaciones', etiqueta: 'Conversaciones', icono: '✉' },
  { vista: 'pipeline', etiqueta: 'Pipeline comercial', icono: '▤' },
  { vista: 'integraciones', etiqueta: 'Integraciones', icono: '⇄' },
  { vista: 'chatbot', etiqueta: 'Chatbot IA', icono: '✦' },
];

const TITULOS: Record<Vista, { titulo: string; subtitulo: string }> = {
  dashboard: {
    titulo: 'Panel general',
    subtitulo: 'Estado del negocio calculado con los datos guardados en este navegador.',
  },
  contactos: {
    titulo: 'Contactos',
    subtitulo: 'Registra, busca, filtra y consulta clientes y prospectos.',
  },
  conversaciones: {
    titulo: 'Bandeja de conversaciones',
    subtitulo: 'Conversaciones simuladas de WhatsApp, Instagram, Facebook, Telegram y correo.',
  },
  pipeline: {
    titulo: 'Pipeline comercial',
    subtitulo: 'Sigue cada oportunidad desde el primer contacto hasta el cierre.',
  },
  integraciones: {
    titulo: 'Integraciones',
    subtitulo: 'Canales de mensajería, agentes de IA, MCP y API. Las credenciales viven solo en el servidor.',
  },
  chatbot: {
    titulo: 'Chatbot IA',
    subtitulo: 'Asistente que solo responde con los datos guardados en este CRM.',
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
            <Dashboard db={db} onAbrirConversacion={irAConversacion} onIrA={setVista} />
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
          {vista === 'conversaciones' && (
            <Conversations
              db={db}
              focusConversacionId={focusConversacionId}
              onAgregarMensaje={store.agregarMensaje}
              onActualizarConversacion={store.actualizarConversacion}
              onCrearConversacion={store.crearConversacion}
              onVerContacto={irAContacto}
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
            <Integrations onIrChatbot={() => setVista('chatbot')} />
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
