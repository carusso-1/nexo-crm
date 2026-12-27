import { useCallback, useEffect, useState } from 'react';
import { Badge, Vacio } from '../components/ui';
import {
  obtenerEstadoIntegraciones,
  verificarIntegracion,
  type EstadoIntegraciones,
} from '../services/integrationsApi';
import {
  listarEjecuciones,
  tokenDeSesion,
  type EjecucionAgente,
} from '../services/operationsApi';

interface Props {
  workspaceId?: string | null;
  onNotificar?: (tipo: 'exito' | 'error', texto: string) => void;
}

export const BASE_PRODUCCION = 'https://nexo-crm-woad.vercel.app';

type Pestana = 'canales' | 'agentes' | 'mcp';

interface CanalInfo {
  id: keyof EstadoIntegraciones['canales'];
  nombre: string;
  letra: string;
  descripcion: string;
  webhook?: string;
  variables: string[];
  pasos: string[];
  nota?: string;
}

const CANALES: CanalInfo[] = [
  {
    id: 'whatsapp',
    nombre: 'WhatsApp (Cloud API)',
    letra: 'W',
    descripcion: 'Mensajes entrantes por webhook y respuestas salientes desde la bandeja.',
    webhook: `${BASE_PRODUCCION}/api/webhooks/whatsapp`,
    variables: ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'META_APP_SECRET', 'META_WEBHOOK_VERIFY_TOKEN'],
    pasos: [
      'En Meta for Developers crea una app, agrega el producto WhatsApp y registra un número (o usa el de prueba).',
      'Obtén el token de acceso (el temporal vale 24 h; para producción crea un usuario del sistema con token permanente) y el Phone Number ID.',
      'Elige un valor secreto para META_WEBHOOK_VERIFY_TOKEN (inventado por ti) y pon el mismo en Vercel y en la configuración del webhook de Meta.',
      'Copia META_APP_SECRET de tu app de Meta a Vercel.',
      'En Meta → WhatsApp → Configuración → Webhook: pega la URL de arriba, verifica el token y suscribe el campo messages.',
    ],
    nota: 'Si el token no está en Vercel, los mensajes quedan solo en el CRM y el envío saliente se reporta como no configurado.',
  },
  {
    id: 'facebook',
    nombre: 'Facebook Messenger',
    letra: 'f',
    descripcion: 'Conversaciones de tu Página de Facebook (webhook + Send API).',
    webhook: `${BASE_PRODUCCION}/api/webhooks/facebook`,
    variables: ['META_PAGE_TOKEN', 'META_APP_SECRET', 'META_WEBHOOK_VERIFY_TOKEN'],
    pasos: [
      'En tu app de Meta agrega el producto Messenger y conecta tu Página.',
      'Genera un token de Página de larga duración (flujo de long-lived token) y guárdalo como META_PAGE_TOKEN en Vercel.',
      'Configura el webhook con la URL de arriba y suscribe los campos messages y messaging_postbacks.',
    ],
  },
  {
    id: 'instagram',
    nombre: 'Instagram Messaging',
    letra: '◎',
    descripcion: 'DMs de tu cuenta profesional de Instagram conectada a una Página de Facebook.',
    webhook: `${BASE_PRODUCCION}/api/webhooks/instagram`,
    variables: ['META_PAGE_TOKEN', 'META_APP_SECRET', 'META_WEBHOOK_VERIFY_TOKEN'],
    pasos: [
      'Tu cuenta de Instagram debe ser profesional (creador/empresa) y estar vinculada a tu Página de Facebook.',
      'Usa el mismo META_PAGE_TOKEN de la Página (los DM de Instagram se responden con la Send API).',
      'Configura el webhook con la URL de arriba y suscribe el campo messages.',
    ],
    nota: 'La ventana de respuesta de 24 h aplica en Instagram/Facebook: pasado ese tiempo la plataforma rechazará el envío.',
  },
  {
    id: 'telegram',
    nombre: 'Telegram',
    letra: 'T',
    descripcion: 'Bot que recibe mensajes por webhook y responde desde la bandeja.',
    webhook: `${BASE_PRODUCCION}/api/webhooks/telegram`,
    variables: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET'],
    pasos: [
      'En Telegram habla con @BotFather → /newbot: obtén el token del bot.',
      'Inventa un secreto y guárdalo como TELEGRAM_WEBHOOK_SECRET en Vercel.',
      'Registra el webhook abriendo en tu navegador: https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=<URL_DE_ARRIBA>&secret_token=<TU_SECRETO>',
      'Escribe al bot: el mensaje aparecerá en la bandeja de Nexo CRM.',
    ],
  },
  {
    id: 'paginaWeb',
    nombre: 'Página web (widget)',
    letra: '◉',
    descripcion: 'Chat público para tu sitio: cada mensaje crea/actualiza la conversación «Página web».',
    webhook: `${BASE_PRODUCCION}/api/webhooks/web`,
    variables: [],
    pasos: [
      'Sin credenciales: el endpoint ya está activo.',
      'Pega el fragmento de abajo en el HTML de tu sitio (antes de </body>).',
      'El widget abre el Chatbot del CRM en modo visitante; las respuestas del equipo se ven en la bandeja.',
      'También puedes llamar al endpoint con POST { nombre?, correo?, mensaje } desde tu propio formulario.',
    ],
  },
  {
    id: 'n8n',
    nombre: 'n8n (webhook listo)',
    letra: 'n8',
    descripcion: 'Eventos del CRM hacia n8n (con firma HMAC) y acciones desde n8n hacia el CRM.',
    variables: ['N8N_WEBHOOK_URL', 'N8N_WEBHOOK_SECRET'],
    pasos: [
      'En n8n crea un workflow con un nodo Webhook y copia su URL de producción → N8N_WEBHOOK_URL en Vercel.',
      'Define un secreto compartido (N8N_WEBHOOK_SECRET). Al salir, Nexo CRM firma cada evento en la cabecera X-CRM-Signature (HMAC-SHA256); valídala en n8n si quieres seguridad extra.',
      'Entrada: apunta un nodo HTTP Request de n8n a la URL de abajo con la cabecera X-CRM-Webhook-Secret y un cuerpo { "accion": "...", ... }.',
      'Acciones disponibles: registrar_mensaje (defecto), crear_contacto, cambiar_estado, crear_oportunidad, cambiar_etapa.',
      'Eventos que emite: contacto.creado, conversacion.creada, conversacion.actualizada, mensaje.recibido, mensaje.enviado, oportunidad.creada, oportunidad.actualizada.',
    ],
  },
];

const AGENTES = [
  {
    id: 'openrouter' as const,
    nombre: 'OpenRouter',
    letra: 'OR',
    descripcion: 'Gateway multi-modelo: eliges el modelo por nombre (incluye opciones gratuitas cuando el catálogo las ofrece).',
    variables: ['OPENROUTER_API_KEY', 'OPENROUTER_MODEL (opcional, defecto openrouter/free)', 'OPENROUTER_MODEL_BACKUP (opcional, defecto z-ai/glm-5.3:free)'],
    pasos: [
      'Crea una clave en openrouter.ai → Settings → API Keys.',
      'Guárdala SOLO en Vercel. (Opcional) OPENROUTER_MODEL con el id exacto del modelo que quieras.',
      'En el chatbot puedes elegir OpenRouter como proveedor.',
    ],
  },
  {
    id: 'openai' as const,
    nombre: 'ChatGPT (OpenAI)',
    letra: 'AI',
    descripcion: 'Modelo de lenguaje vía API de OpenAI para el chatbot interno, siempre limitado a los datos del CRM.',
    variables: ['OPENAI_API_KEY', 'OPENAI_MODEL (opcional, defecto gpt-4o-mini)'],
    pasos: [
      'Crea una clave en platform.openai.com → API Keys.',
      'Guárdala SOLO en Vercel (Settings → Environment Variables). Nunca en el frontend ni en GitHub.',
      '(Opcional) OPENAI_MODEL con otro modelo, por ejemplo gpt-4o.',
    ],
  },
  {
    id: 'anthropic' as const,
    nombre: 'Claude (Anthropic)',
    letra: 'C',
    descripcion: 'Modelo Claude vía API de Anthropic, con el mismo prompt estricto acotado al CRM.',
    variables: ['ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL (opcional)'],
    pasos: [
      'Crea una clave en console.anthropic.com → API Keys.',
      'Guárdala solo en Vercel. (Opcional) ANTHROPIC_MODEL, por ejemplo claude-sonnet-4-5.',
    ],
  },
  {
    id: 'meta' as const,
    nombre: 'Meta AI / Muse (Llama API)',
    letra: 'M',
    descripcion: 'Modelos abiertos de Meta vía Llama API (endpoint compatible con OpenAI).',
    variables: ['META_API_KEY', 'META_MODEL / META_API_BASE_URL (opcionales)'],
    pasos: [
      'Obtén una clave de Llama API en tu cuenta de Meta AI.',
      'Guárdala solo en Vercel. Puedes ajustar META_MODEL y META_API_BASE_URL si tu plan usa otro endpoint.',
    ],
  },
];

const HERRAMIENTAS_MCP = [
  'crm_resumen', 'crm_buscar_contactos', 'crm_obtener_contacto', 'crm_crear_contacto',
  'crm_actualizar_contacto', 'crm_listar_conversaciones', 'crm_obtener_conversacion',
  'crm_responder_conversacion', 'crm_actualizar_conversacion', 'crm_listar_oportunidades',
  'crm_crear_oportunidad', 'crm_cambiar_etapa_oportunidad',
];

function BloqueCodigo({ codigo, id, copiadoId, alCopiar }: {
  codigo: string;
  id: string;
  copiadoId: string | null;
  alCopiar: (id: string, texto: string) => void;
}) {
  return (
    <div className="codeblock-wrap">
      <pre className="codeblock">{codigo}</pre>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => alCopiar(id, codigo)}>
        {copiadoId === id ? '¡Copiado!' : 'Copiar'}
      </button>
    </div>
  );
}

export function Integrations({ onIrChatbot, workspaceId, onNotificar }: { onIrChatbot: () => void } & Props) {
  const [pestana, setPestana] = useState<Pestana>('canales');
  const [estado, setEstado] = useState<EstadoIntegraciones | null>(null);
  const [cargando, setCargando] = useState(true);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [verificando, setVerificando] = useState<string | null>(null);
  const [resultadoVerificacion, setResultadoVerificacion] = useState<Record<string, string>>({});
  const [ejecuciones, setEjecuciones] = useState<EjecucionAgente[]>([]);

  const verificarCanal = useCallback(async (canal: string) => {
    setVerificando(canal);
    try {
      const token = await tokenDeSesion();
      if (!token) {
        setResultadoVerificacion((p) => ({ ...p, [canal]: 'Inicia sesión primero: la verificación usa tu sesión.' }));
        onNotificar?.('error', 'Inicia sesión para verificar integraciones.');
        return;
      }
      const resultado = await verificarIntegracion(canal, token);
      setResultadoVerificacion((p) => ({ ...p, [canal]: `${resultado.ok ? 'Conectado' : 'No conectado'}: ${resultado.detalle}` }));
      onNotificar?.(resultado.ok ? 'exito' : 'error', resultado.detalle);
      await recargarEstado();
    } catch (err) {
      const texto = err instanceof Error ? err.message : 'Error de verificación';
      setResultadoVerificacion((p) => ({ ...p, [canal]: texto }));
      onNotificar?.('error', texto);
    } finally {
      setVerificando(null);
    }
  }, [onNotificar]);

  const recargarEstado = useCallback(async () => {
    setCargando(true);
    try {
      setEstado(await obtenerEstadoIntegraciones());
    } catch {
      setEstado(null);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void recargarEstado();
  }, [recargarEstado]);

  useEffect(() => {
    if (!workspaceId) return;
    let vivo = true;
    void listarEjecuciones(workspaceId, 100)
      .then((runs) => { if (vivo) setEjecuciones(runs); })
      .catch(() => undefined);
    return () => { vivo = false; };
  }, [workspaceId]);

  const copiar = useCallback(async (id: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoId(id);
      window.setTimeout(() => setCopiadoId(null), 2200);
    } catch {
      setCopiadoId(null);
    }
  }, []);

  const pillCanal = (configurado: boolean | undefined) => {
    if (!estado) return <Badge tono="gris">Sin servidor API aquí</Badge>;
    return configurado
      ? <Badge tono="verde">Configurado en servidor</Badge>
      : <Badge tono="ambar">Pendiente de credenciales</Badge>;
  };

  const widgetSnippet = `<script src="${BASE_PRODUCCION}/widget.js" async></script>`;
  const curlMcp = `curl -X POST ${BASE_PRODUCCION}/api/mcp \\
  -H "Authorization: Bearer TU_CRM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;
  const curlApi = `curl ${BASE_PRODUCCION}/api/v1/metrics \\
  -H "Authorization: Bearer TU_CRM_API_KEY"`;
  const configMcpLocal = JSON.stringify({
    mcpServers: {
      'nexo-crm': {
        command: 'node',
        args: ['mcp-server/server.mjs'],
        env: {
          CRM_MCP_URL: `${BASE_PRODUCCION}/api/mcp`,
          CRM_API_KEY: 'TU_CRM_API_KEY',
        },
      },
    },
  }, null, 2);

  return (
    <div className="module">
      <div className="simulated-note" role="note">
        <strong>Las credenciales viven solo en el servidor (Vercel).</strong> Esta pantalla
        nunca guarda claves en el navegador: muestra el estado consultando
        <code> /api/integrations/status</code> (solo booleanos, jamás valores).
        Si abres el CRM desde GitHub Pages, aquí verás «Sin servidor API»: los endpoints
        existen al abrir la app desde Vercel.
      </div>

      <div className="module-toolbar">
        <div className="tabs" role="tablist" aria-label="Secciones de integraciones">
          <button type="button" role="tab" aria-selected={pestana === 'canales'} className={`tab-btn${pestana === 'canales' ? ' tab-active' : ''}`} onClick={() => setPestana('canales')}>
            Canales de mensajería
          </button>
          <button type="button" role="tab" aria-selected={pestana === 'agentes'} className={`tab-btn${pestana === 'agentes' ? ' tab-active' : ''}`} onClick={() => setPestana('agentes')}>
            Agentes de IA
          </button>
          <button type="button" role="tab" aria-selected={pestana === 'mcp'} className={`tab-btn${pestana === 'mcp' ? ' tab-active' : ''}`} onClick={() => setPestana('mcp')}>
            MCP + API
          </button>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void recargarEstado()} disabled={cargando}>
          {cargando ? 'Comprobando…' : 'Probar conexión'}
        </button>
      </div>

      {pestana === 'canales' && (
        <div className="cards-grid">
          {CANALES.map((canal) => (
            <article key={canal.id} className="panel integration-card">
              <header className="integration-head">
                <span className="avatar avatar-md" aria-hidden="true">{canal.letra}</span>
                <div>
                  <h2>{canal.nombre}</h2>
                  <p className="muted small">{canal.descripcion}</p>
                </div>
                <span className="integration-pill">{pillCanal(estado?.canales[canal.id])}</span>
              </header>

              {canal.webhook && (
                <BloqueCodigo id={`wh-${canal.id}`} codigo={canal.webhook} copiadoId={copiadoId} alCopiar={copiar} />
              )}
              {canal.id === 'n8n' && (
                <>
                  <p className="small muted">Entrada (n8n → CRM):</p>
                  <BloqueCodigo id="wh-n8n-in" codigo={`${BASE_PRODUCCION}/api/webhooks/n8n`} copiadoId={copiadoId} alCopiar={copiar} />
                </>
              )}
              {canal.id === 'paginaWeb' && (
                <BloqueCodigo id="widget" codigo={widgetSnippet} copiadoId={copiadoId} alCopiar={copiar} />
              )}

              {canal.variables.length > 0 && (
                <p className="small">
                  <strong>Variables en Vercel:</strong>{' '}
                  {canal.variables.map((v) => <code key={v} className="env-name">{v}</code>)}
                </p>
              )}

              <details className="int-steps">
                <summary>Cómo configurarlo paso a paso</summary>
                <ol>
                  {canal.pasos.map((paso) => <li key={paso.slice(0, 40)}>{paso}</li>)}
                </ol>
              </details>
              {canal.nota && <p className="muted small">{canal.nota}</p>}
              {canal.id !== 'paginaWeb' && (
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={verificando === canal.id}
                    onClick={() => void verificarCanal(canal.id)}
                  >
                    {verificando === canal.id ? 'Verificando…' : 'Verificar conexión (real)'}
                  </button>
                  {resultadoVerificacion[canal.id] && (
                    <p className="small" style={{ marginTop: 6 }}>{resultadoVerificacion[canal.id]}</p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {pestana === 'agentes' && (
        <>
          <div className="cards-grid">
            {AGENTES.map((agente) => (
              <article key={agente.id} className="panel integration-card">
                <header className="integration-head">
                  <span className="avatar avatar-md" aria-hidden="true">{agente.letra}</span>
                  <div>
                    <h2>{agente.nombre}</h2>
                    <p className="muted small">{agente.descripcion}</p>
                  </div>
                  <span className="integration-pill">{pillCanal(estado?.ia[agente.id])}</span>
                </header>
                <p className="small">
                  <strong>Variables en Vercel:</strong>{' '}
                  {agente.variables.map((v) => <code key={v} className="env-name">{v}</code>)}
                </p>
                <details className="int-steps">
                  <summary>Cómo configurarlo paso a paso</summary>
                  <ol>
                    {agente.pasos.map((paso) => <li key={paso.slice(0, 40)}>{paso}</li>)}
                  </ol>
                </details>
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={verificando === agente.id}
                    onClick={() => void verificarCanal(agente.id)}
                  >
                    {verificando === agente.id ? 'Verificando…' : 'Verificar clave (real)'}
                  </button>
                  {resultadoVerificacion[agente.id] && (
                    <p className="small" style={{ marginTop: 6 }}>{resultadoVerificacion[agente.id]}</p>
                  )}
                </div>
              </article>
            ))}
          </div>

          <section className="panel">
            <div className="panel-header">
              <h2>Chatbot interno del CRM</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={onIrChatbot}>
                Abrir chatbot
              </button>
            </div>
            <p className="muted">
              El asistente responde <strong>solo con datos de este CRM</strong> (contactos,
              conversaciones, oportunidades e indicadores). Si la respuesta no está en la base,
              lo dice en vez de inventar. Si configuras una clave de IA en Vercel la usa como
              redacción; si no, responde con el generador local determinista. En el chat puedes
              elegir el proveedor (automático prueba OpenAI → Anthropic → Meta).
            </p>
            {estado === null && !cargando && (
              <p className="muted small">Sin servidor API en este origen: el chatbot funcionará en modo local.</p>
            )}
          </section>
        </>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2>AI Control Tower — consumo y costos</h2>
          <Badge tono="azul">{ejecuciones.length} ejecuciones registradas</Badge>
        </div>
        {ejecuciones.length === 0 ? (
          <p className="muted small">
            Todavía no hay ejecuciones con tokens/costo reportado. Aparecerán al usar el chatbot
            o el clasificador con un proveedor configurado en Vercel.
          </p>
        ) : (
          <>
            <p className="small">
              <strong>Tokens:</strong> entrada {ejecuciones.reduce((s, e) => s + (e.tokensEntrada ?? 0), 0)} ·
              salida {ejecuciones.reduce((s, e) => s + (e.tokensSalida ?? 0), 0)} ·{' '}
              <strong>Costo reportado por el proveedor:</strong>{' '}
              {ejecuciones.some((e) => e.costoReportado !== null)
                ? `$${ejecuciones.reduce((s, e) => s + (e.costoReportado ?? 0), 0).toFixed(4)} USD`
                : 'no reportado por el proveedor (los montos estimados se identifican como tales)'}
            </p>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fecha</th><th>Proveedor · Modelo</th><th>Evento</th><th>Estado</th><th>Duración</th></tr></thead>
                <tbody>
                  {ejecuciones.slice(0, 10).map((e) => (
                    <tr key={e.id}>
                      <td>{new Date(e.fecha).toLocaleString('es-MX')}</td>
                      <td>{e.proveedor} · {e.modelo}</td>
                      <td>{e.evento}</td>
                      <td><Badge tono={e.estado === 'ok' ? 'verde' : e.estado === 'local' ? 'gris' : 'ambar'}>{e.estado}</Badge></td>
                      <td>{e.duracionMs !== null ? `${e.duracionMs} ms` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">
              Presupuesto: define <code className="env-name">AI_BUDGET_MONTHLY_USD</code> en Vercel para suspender
              automáticamente las llamadas a IA externas al alcanzarlo (el generador local sigue disponible).
            </p>
          </>
        )}
      </section>

      {pestana === 'mcp' && (
        <div className="cards-grid cards-grid-1">
          <section className="panel integration-card">
            <header className="integration-head">
              <span className="avatar avatar-md" aria-hidden="true">M</span>
              <div>
                <h2>MCP (Model Context Protocol)</h2>
                <p className="muted small">Herramientas para agentes (Claude, IDEs, automatizaciones) sobre contactos, conversaciones y oportunidades.</p>
              </div>
              <span className="integration-pill">{pillCanal(estado?.mcp)}</span>
            </header>
            <p className="small">
              <strong>Remoto (HTTP):</strong> <code className="env-name">{`${BASE_PRODUCCION}/api/mcp`}</code>{' '}
              con <code className="env-name">Authorization: Bearer CRM_API_KEY</code>.
            </p>
            <BloqueCodigo id="curl-mcp" codigo={curlMcp} copiadoId={copiadoId} alCopiar={copiar} />
            <p className="small"><strong>Herramientas:</strong></p>
            <p className="tags">
              {HERRAMIENTAS_MCP.map((h) => <code key={h} className="tag env-name">{h}</code>)}
            </p>
            <details className="int-steps">
              <summary>Cliente local por stdio (Claude Desktop / Claude Code)</summary>
              <p>
                En el repo viene <code>mcp-server/server.mjs</code> (puente stdio → MCP remoto).
                Ejecuta <code>npm run mcp</code> con <code>CRM_API_KEY</code> en el entorno, o pega
                esta configuración en tu cliente MCP:
              </p>
              <BloqueCodigo id="config-mcp" codigo={configMcpLocal} copiadoId={copiadoId} alCopiar={copiar} />
            </details>
          </section>

          <section className="panel integration-card">
            <header className="integration-head">
              <span className="avatar avatar-md" aria-hidden="true">API</span>
              <div>
                <h2>API REST (todos los permisos con clave)</h2>
                <p className="muted small">CRUD completo del CRM protegido con <code>CRM_API_KEY</code>. Sin clave configurada, la API no responde (fail-closed).</p>
              </div>
              <span className="integration-pill">{pillCanal(estado?.apiRest)}</span>
            </header>
            <ul className="mini-list">
              <li><code>GET /api/v1/health</code><span className="muted small">pública, sin clave</span></li>
              <li><code>GET /api/v1/metrics</code></li>
              <li><code>GET · POST /api/v1/contactos</code><span className="muted small">?busqueda=&amp;canal=</span></li>
              <li><code>GET · PATCH /api/v1/contactos/:id</code></li>
              <li><code>GET · POST /api/v1/conversaciones</code></li>
              <li><code>GET · PATCH /api/v1/conversaciones/:id</code></li>
              <li><code>POST /api/v1/conversaciones/:id/mensajes</code></li>
              <li><code>GET · POST /api/v1/oportunidades</code><span className="muted small">?etapa=</span></li>
              <li><code>GET · PATCH /api/v1/oportunidades/:id</code></li>
            </ul>
            <BloqueCodigo id="curl-api" codigo={curlApi} copiadoId={copiadoId} alCopiar={copiar} />
            <details className="int-steps">
              <summary>Activar la clave (una sola vez)</summary>
              <ol>
                <li>Genera una clave larga y secreta (ej. 32+ caracteres aleatorios). No la pegues en el chat ni en este CRM.</li>
                <li>En Vercel → tu proyecto → Settings → Environment Variables crea <code>CRM_API_KEY</code> para Production (y Preview si quieres).</li>
                <li>Usa esa clave solo desde tus clientes/servidores (n8n, MCP local, scripts). Nunca en código del frontend.</li>
                <li>Sin <code>CRM_API_KEY</code> en Vercel, <code>/api/v1/*</code> y <code>/api/mcp</code> responden 503 a propósito.</li>
              </ol>
            </details>
          </section>

          {estado === null && !cargando && (
            <Vacio titulo="Sin servidor API en este origen" texto="Abre el CRM desde https://nexo-crm-woad.vercel.app para ver el estado real de MCP/API." />
          )}
        </div>
      )}
    </div>
  );
}
