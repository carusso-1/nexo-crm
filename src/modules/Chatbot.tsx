import { useRef, useState } from 'react';
import { Badge } from '../components/ui';
import {
  preguntarChatRemoto,
  type ProveedorChat,
} from '../services/integrationsApi';
import type { CRMDatabase } from '../types/models';
import { responderLocal } from '../utils/chatLocal';

interface MensajeChat {
  id: string;
  rol: 'usuario' | 'bot';
  texto: string;
  modo?: string;
  fuentes?: string[];
}

const PREGUNTAS_RAPIDAS = [
  '¿Cuántas conversaciones abiertas hay?',
  '¿Cuál es el valor de las oportunidades activas?',
  '¿Qué oportunidades están en negociación?',
  'Dame un resumen del pipeline',
  'Busca contactos de Café Bruma',
];

const SALUDO =
  'Hola, soy Nexo. Solo puedo responder con datos de este CRM (contactos, conversaciones, oportunidades e indicadores). Si algo no está en la base, te lo diré en vez de inventarlo. ¿Qué quieres consultar?';

/**
 * Chatbot acotado al CRM.
 * 1) Intenta el servidor (/api/chat en Vercel): con clave de IA responde un modelo
 *    con el contexto real de Supabase; sin clave, el servidor genera la respuesta local.
 * 2) Si no hay servidor (GitHub Pages / desarrollo), responde aquí mismo solo con `db`.
 */
export function Chatbot({ db }: { db: CRMDatabase }) {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([
    { id: 'saludo', rol: 'bot', texto: SALUDO, modo: 'local', fuentes: ['crm:datos'] },
  ]);
  const [entrada, setEntrada] = useState('');
  const [proveedor, setProveedor] = useState<ProveedorChat>('auto');
  const [enviando, setEnviando] = useState(false);
  const finRef = useRef<HTMLDivElement | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;

  const desplazar = () => {
    window.setTimeout(() => finRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  };

  const enviarTexto = async (textoCrudo: string) => {
    const texto = textoCrudo.trim();
    if (!texto || enviando) return;
    const idUsuario = `u-${Date.now()}`;
    setMensajes((prev) => [...prev, { id: idUsuario, rol: 'usuario', texto }]);
    setEntrada('');
    setEnviando(true);
    desplazar();

    try {
      const remoto = await preguntarChatRemoto(texto, proveedor);
      setMensajes((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          rol: 'bot',
          texto: remoto.respuesta,
          modo: remoto.modo,
          fuentes: remoto.fuentes,
        },
      ]);
    } catch {
      const local = responderLocal(dbRef.current, texto);
      setMensajes((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          rol: 'bot',
          texto: local.respuesta,
          modo: 'local',
          fuentes: local.fuentes,
        },
      ]);
    } finally {
      setEnviando(false);
      desplazar();
    }
  };

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    void enviarTexto(entrada);
  };

  return (
    <div className="module">
      <div className="simulated-note" role="note">
        <strong>Asistente acotado al CRM.</strong> Solo responde con la información guardada en
        contactos, conversaciones, oportunidades e indicadores de esta app. No usa internet ni
        conocimientos externos: si el dato no está en la base de datos, lo dirá explícitamente.
      </div>

      <section className="panel chatbot-panel" aria-label="Chatbot interno del CRM">
        <header className="chat-header">
          <div>
            <h2>Nexo · asistente del CRM</h2>
            <p className="muted small">
              {enviando ? 'Consultando los datos…' : 'En línea · responde solo desde la base de datos del CRM'}
            </p>
          </div>
          <label className="chat-provider">
            <span className="muted small">Proveedor IA</span>
            <select
              className="input input-sm"
              value={proveedor}
              onChange={(e) => setProveedor(e.target.value as ProveedorChat)}
              aria-label="Proveedor de IA preferido"
            >
              <option value="auto">Automático (servidor)</option>
              <option value="openai">ChatGPT (OpenAI)</option>
              <option value="anthropic">Claude (Anthropic)</option>
              <option value="meta">Meta / Llama</option>
            </select>
          </label>
        </header>

        <div className="chatbot-chips" aria-label="Preguntas rápidas">
          {PREGUNTAS_RAPIDAS.map((pregunta) => (
            <button
              key={pregunta}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void enviarTexto(pregunta)}
              disabled={enviando}
            >
              {pregunta}
            </button>
          ))}
        </div>

        <div className="chat-messages chatbot-messages" aria-live="polite">
          {mensajes.map((m) => (
            <div key={m.id} className={`bubble-row ${m.rol === 'usuario' ? 'bubble-agente' : 'bubble-contacto'}`}>
              <div className="bubble">
                <p className="bubble-sender">{m.rol === 'usuario' ? 'Tú' : 'Nexo IA'}</p>
                <p className="bubble-text">{m.texto}</p>
                {m.rol === 'bot' && (
                  <p className="bubble-meta">
                    {m.modo && <Badge tono={m.modo.startsWith('ia') ? 'turquesa' : 'gris'}>{m.modo}</Badge>}
                    {(m.fuentes ?? []).map((f) => (
                      <Badge key={f} tono="azul">{f}</Badge>
                    ))}
                  </p>
                )}
              </div>
            </div>
          ))}
          <div ref={finRef} />
        </div>

        <form onSubmit={enviar} className="chat-form">
          <label className="sr-only" htmlFor="chatbot-entrada">Escribir pregunta para el asistente</label>
          <textarea
            id="chatbot-entrada"
            className="input"
            rows={2}
            value={entrada}
            onChange={(e) => setEntrada(e.target.value)}
            placeholder="Pregunta solo sobre los datos del CRM… Ej. ¿Qué contactos tengo en negociación?"
          />
          <button type="submit" className="btn btn-primary" disabled={!entrada.trim() || enviando}>
            {enviando ? 'Pensando…' : 'Preguntar'}
          </button>
        </form>

        <div className="chatbot-footer-actions">
          <p className="muted small">
            La insignia muestra el modo: <em>ia-*</em> = modelo en el servidor con contexto del CRM;
            <em> local</em> = generador local sin IA externa. Ambos se limitan a la base de datos.
          </p>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setMensajes([{ id: 'saludo', rol: 'bot', texto: SALUDO, modo: 'local', fuentes: ['crm:datos'] }])}
          >
            Limpiar conversación
          </button>
        </div>
      </section>
    </div>
  );
}
