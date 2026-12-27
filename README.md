# NEXO CRM 2.0 — AI Operations Hub

> CRM conversacional, comercial y agéntico (Top Learning · grupo E1601.2).
> Evolución de la Fase 011 sobre el stack validado (Vite + React + Supabase + Vercel Functions).
> Estado por fase: [`STATUS.md`](STATUS.md) · Arquitectura: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ·
> Integraciones: [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) · Seguridad: [`docs/SECURITY.md`](docs/SECURITY.md) ·
> API/MCP: [`docs/API.md`](docs/API.md) · Guías: [`docs/GUIDES.md`](docs/GUIDES.md) · Pruebas: [`TEST_REPORT.md`](TEST_REPORT.md)

## Módulos 2.0

Inicio (dashboard ejecutivo) · Bandeja de entrada omnicanal (Realtime, modo humano/copiloto/autónomo, notas privadas, borrador IA) · Contactos (empresa, responsable, campos personalizados) · Empresas · Ventas y oportunidades (7 etapas + campos comerciales) · Tareas · Agentes de IA (AI Agent Studio) · Base de conocimiento · Automatizaciones (n8n) · Integraciones (canales + verificación real) · Copiloto IA acotado al CRM · Analítica · Equipo · Configuración.

- **Auth + aislamiento:** cuentas Supabase Auth con workspace propio y RLS por workspace (datos demo «Comercial Nova México» por workspace nuevo).
- **Canales:** webhooks entrantes (WhatsApp/Facebook/Instagram/Telegram/Web/n8n) con idempotencia; salida desde la bandeja con bloqueo servidor de modo humano/autónomo.
- **IA:** OpenRouter (proveedor inicial configurable), OpenAI, Anthropic y Meta/Llama; clasificador con salida estructurada validada + fallback local; chatbot/copiloto solo con datos del CRM.
- **API/MCP:** REST `/api/v1/*` y MCP remoto `/api/mcp` (+ puente stdio `npm run mcp`), fail-closed sin `CRM_API_KEY`.

## Qué no está conectado todavía (honesto)

Telegram/WhatsApp/Facebook/Instagram **reales** y los modelos generativos requieren tus credenciales en Vercel (ver `docs/INTEGRATIONS.md`). Sin ellas, la app funciona en modo local/demo y lo indica en pantalla: nunca se muestra un canal como conectado sin verificarlo.

## Versión publicada

- **Código (repositorio público):** https://github.com/carusso-1/nexo-crm
- **Aplicación en vivo (Vercel, producción):** https://nexo-crm-woad.vercel.app/
- **Aplicación en vivo (GitHub Pages):** https://carusso-1.github.io/nexo-crm/

El proyecto de Vercel está conectado al repositorio: cada push a `main` despliega
automáticamente. Sus variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`
(Production + Preview) ya están configuradas en Vercel.
**Novedad 2.0:** al abrir la app se pide **iniciar sesión** (o crear cuenta); cada
cuenta recibe su propio workspace con la demo de Comercial Nova México.

> La versión publicada es la misma app estática compilada (rama `gh-pages` del repo).
> Cuando se compila con las variables de Supabase, **local y publicado comparten la
> misma base en la nube**; sin ellas, cada navegador guarda su propia copia local.

## ¿Qué es este proyecto?

**Nexo CRM** es una aplicación web tipo CRM (Customer Relationship Management) construida
desde cero en su primera versión funcional. Ayuda a una empresa ficticia a centralizar:

- sus **contactos** (clientes y prospectos),
- sus **conversaciones** simuladas de WhatsApp, Instagram, Facebook, Telegram y correo,
- sus **oportunidades comerciales** (pipeline de ventas),
- y a ver el **estado general del negocio** en un panel.

Todo funciona **en local, en tu navegador, sin servidores externos y sin cuentas**.
En esta fase los datos son ficticios y se guardan con LocalStorage.

> **Aviso permanente de la interfaz:** “Modo demostración local”. Ningún mensaje se envía
> a plataformas reales y ningún botón finge conectarse a servicios externos.

## ¿Qué problema resuelve?

Sin un CRM, la información de clientes queda dispersa entre chats, correos y notas sueltas.
Nexo CRM muestra, en un solo lugar y con datos siempre actualizados:

- quiénes son tus contactos y cómo llegaron a ti,
- qué conversaciones tienes abiertas, pendientes o resueltas (y con qué prioridad),
- qué oportunidades comerciales existen, en qué etapa están y cuánto valen en conjunto.

Los indicadores del panel **no son números escritos a mano**: se calculan en vivo desde
los datos guardados. Si registras un contacto, respondes una conversación o mueves una
oportunidad, el panel cambia al instante.

## Tecnologías utilizadas

| Tecnología | Para qué sirve aquí |
|---|---|
| **React 19** | Construir la interfaz por componentes |
| **TypeScript 5** | Modelos de datos tipados (`Contact`, `Conversation`, `Message`, `Opportunity`) |
| **Vite 6** | Levantar el servidor de desarrollo y compilar la app |
| **CSS puro** | Diseño responsive (menú lateral, tarjetas, tablas, tablero) sin librerías extra |
| **Supabase (PostgreSQL)** | Base de datos en la nube: guarda contactos, conversaciones, mensajes y oportunidades |
| **LocalStorage** | Respaldo automático si Supabase no está configurado o no hay conexión |

No se usan librerías de UI ni de estado: a propósito, para mantener el proyecto simple
y fácil de estudiar en esta fase.

## ¿Cómo está organizado?

```
nexo-crm/
├── index.html                 # Página que carga la app (título en español)
├── package.json               # Dependencias y comandos (dev / build / preview)
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx               # Punto de entrada: monta React
    ├── App.tsx                # Layout: menú lateral, encabezado, toast y navegación
    ├── styles.css             # Todos los estilos (una sola hoja, responsive)
    ├── types/
    │   └── models.ts          # LOS MODELOS: Contact, Conversation, Message, Opportunity
    ├── data/
    │   └── seed.ts            # Datos ficticios iniciales (12 / 10 / 8), solo la 1ª vez
    ├── services/
    │   └── storage.ts         # ÚNICO lugar que toca LocalStorage (cargar/guardar/respaldo)
    ├── hooks/
    │   └── useCRMStore.ts     # Estado global + acciones (crear/editar/responder/mover…)
    ├── components/
    │   ├── ui.tsx             # Avatar, Badge, etiquetas, campos de formulario…
    │   └── Modal.tsx          # Ventana emergente reutilizable
    ├── modules/
    │   ├── Dashboard.tsx      # Módulo 1: indicadores calculados + recientes + pipeline
    │   ├── Contacts.tsx       # Módulo 2: CRUD de contactos, búsqueda y filtros
    │   ├── Conversations.tsx  # Módulo 3: bandeja (lista / mensajes / contacto)
    │   └── Pipeline.tsx       # Módulo 4: tablero de 5 etapas
    └── utils/
        └── helpers.ts         # ids, fechas y formato de moneda MXN
```

**Idea clave de arquitectura:** la interfaz **nunca** toca LocalStorage directamente.
Todo pasa por `useCRMStore`, que usa el servicio `storage.ts`. El día de mañana se puede
reemplazar ese servicio por una base de datos real (Supabase, una API propia, etc.)
sin reescribir los módulos.

### Relaciones entre datos (por `id`, sin duplicar)

- Un **contacto** puede tener muchas **conversaciones** y muchas **oportunidades**
  (`contactoId`).
- Una **conversación** tiene muchos **mensajes** (viven dentro de la conversación).

## Los cuatro módulos

### 1. Panel general (Dashboard)
Contactos totales, conversaciones abiertas/pendientes/resueltas, oportunidades activas,
su valor estimado total (MXN), las 5 conversaciones más recientes y un resumen visual
del pipeline por etapa. Todo calculado desde los datos reales del estado.

### 2. Contactos
Registrar, ver detalle, editar, buscar por nombre/correo/empresa y filtrar por canal de
origen. Valida campos obligatorios, formato de correo y correos duplicados. El detalle
muestra sus conversaciones y oportunidades asociadas (con botones para saltar a esos módulos).

### 3. Bandeja de conversaciones
Tres zonas: lista · historial de mensajes · datos del contacto. Buscar, filtrar por estado
y canal, cambiar estado (abierta/pendiente/resuelta) y prioridad, escribir respuestas
simuladas (quedan guardadas con fecha y hora) y crear conversaciones nuevas asociadas a
un contacto existente.

### 4. Pipeline comercial
Tablero de 5 columnas: Nuevo prospecto → Contactado → En negociación → Ganado → Perdido.
Crear y editar oportunidades, y cambiar de etapa desde cada tarjeta con un selector.
Cada cambio actualiza el tablero y el Dashboard al instante.

## Integraciones, API, MCP y Chatbot IA

Nexo CRM incluye dos secciones nuevas en el menú (**Integraciones** y **Chatbot IA**)
y una capa de servidor en `api/` (funciones serverless de Vercel). Las credenciales
**nunca** van en el frontend: se configuran como variables de entorno en Vercel.
El detalle completo (inventario de variables) está en `.env.example`.

### Canales de mensajería (`api/webhooks/*` + `api/channels/send`)

| Canal | Entrada (webhook) | Salida | Credenciales en Vercel |
|---|---|---|---|
| WhatsApp | `POST /api/webhooks/whatsapp` (firma Meta) | Cloud API al responder en la bandeja | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` |
| Facebook | `POST /api/webhooks/facebook` | Send API | `META_PAGE_TOKEN`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` |
| Instagram | `POST /api/webhooks/instagram` | Send API (ventana 24 h) | `META_PAGE_TOKEN`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` |
| Telegram | `POST /api/webhooks/telegram` (cabecera secreta) | Bot API `sendMessage` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` |
| Página web | `POST /api/webhooks/web` (público, con límite) | Visible en la bandeja/widget | Ninguna (widget en `public/widget.js`) |
| n8n | `POST /api/webhooks/n8n` (secreto compartido) | Eventos firmados a `N8N_WEBHOOK_URL` | `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` |

- Cada mensaje entrante **crea o reutiliza el contacto** (tabla `identidades_externas`
  vincula el ID de la plataforma con el contacto) y su conversación del canal.
- Al responder desde la bandeja, la app intenta además enviar el mensaje a la
  plataforma (`/api/channels/send`); si el canal no está configurado, no pasa nada malo.
- La pantalla **Integraciones** muestra el estado (consulta `/api/integrations/status`,
  solo booleanos), la URL del webhook para copiar y los pasos de cada proveedor.
- Sin credenciales los endpoints responden `503` a propósito (fail-closed) y la
  sección lo marca como «Pendiente de credenciales».

### n8n (listo para usar)

- **Salida:** eventos `contacto.creado`, `conversacion.creada/actualizada`,
  `mensaje.recibido`, `mensaje.enviado`, `oportunidad.creada/actualizada`
  con cabecera `X-CRM-Signature: sha256=<HMAC>` usando `N8N_WEBHOOK_SECRET`.
- **Entrada:** `POST /api/webhooks/n8n` con `X-CRM-Webhook-Secret` y
  `{ "accion": "registrar_mensaje|crear_contacto|cambiar_estado|crear_oportunidad|cambiar_etapa", ... }`.
- Plantilla importable de ejemplo: `integrations/n8n/ejemplo-workflow.json`.

### Agentes de IA y Chatbot interno (`api/chat.ts`)

- Proveedores soportados: **OpenAI** (`OPENAI_API_KEY`), **Anthropic Claude**
  (`ANTHROPIC_API_KEY`) y **Meta/Llama** (`META_API_KEY`), con modelo configurable.
- El chatbot está **acotado al CRM**: el servidor arma el contexto solo con datos
  reales de Supabase y el prompt prohíbe responder fuera de eso («No lo tengo en el CRM»).
- Sin ninguna clave de IA, entra el *generador local*: responde lo mismo leyendo la base.
- En GitHub Pages o desarrollo sin servidor, el panel usa el mismo generador local
  del lado del cliente contra los datos en memoria.

### MCP y API REST (con clave Bearer)

- **MCP remoto:** `POST /api/mcp` (JSON-RPC: `initialize`, `tools/list`, `tools/call`, recursos).
  Herramientas `crm_resumen`, `crm_buscar_contactos`, `crm_crear_contacto`, … (12 en total).
- **MCP local (stdio):** `npm run mcp` ejecuta `mcp-server/server.mjs`, puente para
  Claude Desktop/Code. Configuración de ejemplo en `mcp-server/EXAMPLE.mcp.json`.
- **API REST:** `/api/v1/health` (pública) y CRUD completo de contactos,
  conversaciones (con mensajes) y oportunidades en `/api/v1/contactos`,
  `/api/v1/conversaciones`, `/api/v1/oportunidades`, `/api/v1/metrics`.
- **Autenticación:** `Authorization: Bearer <CRM_API_KEY>` en todo salvo `health`.
  `CRM_API_KEY` la defines tú en Vercel (nunca en código ni en este chat);
  sin ella, API y MCP responden `503` (cerrados por defecto, a propósito).
- Pruebas locales del servidor: `npm.cmd run test:api` (compila `api/` y ejecuta
  la suite contra tu Supabase; crea un contacto y una conversación de prueba identificables).

> ⚠️ **Seguridad:** la clave publishable es pública por diseño; `CRM_API_KEY` y las
> claves de proveedores/Meta/OpenAI/Anthropic son **secretos de servidor**.
> `SUPABASE_SERVICE_ROLE_KEY` (opcional) salta RLS y tampoco debe salir del servidor.
> Hoy el CRM sigue sin login de usuarios: en producción real hay que proteger
> `/api/channels/send` y el chatbot con autenticación y endurecer las políticas RLS.

## Cómo iniciar la aplicación

### Requisitos
- **Node.js LTS** instalado (incluye `npm`). Verifícalo abriendo una terminal:
  ```
  node -v
  npm -v
  ```
  Si Windows responde “no se reconoce…”, instálalo desde
  [nodejs.org](https://nodejs.org/) (versión LTS, instalador por defecto) o con:
  ```
  winget install --id OpenJS.NodeJS.LTS --exact --source winget
  ```
  Después **cierra y vuelve a abrir** la terminal para que reconozca los comandos.

### Pasos (primera vez)
Desde la carpeta del proyecto (`CRM_20dic26`), en PowerShell:

```powershell
npm.cmd install
npm.cmd run dev
```

> **Si PowerShell dice que no puede cargar `npm.ps1`:** es la política de ejecución
> de scripts de Windows. Tienes dos opciones:
> 1. Usar `npm.cmd` como arriba (funciona igual), o
> 2. Ejecutar una sola vez: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
>    y volver a usar `npm` normal.
> En **CMD** (símbolo del sistema) `npm install` y `npm run dev` funcionan sin ese aviso.

### Dirección para abrir en el navegador
Al ejecutar `npm run dev`, Vite muestra una dirección como **http://localhost:5173/**.
Ábrela en tu navegador (Chrome, Edge, Firefox…). Para detener el servidor: `Ctrl + C`
en la terminal donde lo lanzaste.

### Otros comandos útiles
```powershell
npm.cmd run build     # Compila la versión final en la carpeta dist/ (comprueba errores)
npm.cmd run preview   # Sirve la versión compilada para revisarla tal cual saldría
```

## Base de datos Supabase

- Carpeta **`supabase/`**: configuración del proyecto y la migración SQL
  (`supabase/migrations/20261220172313_nexo_crm_fase011.sql`) que crea las tablas
  `contactos`, `conversaciones`, `mensajes` y `oportunidades`, con claves foráneas,
  validaciones y políticas RLS de demostración (sin login todavía, sin borrado por API).
- Conexión en el código: `src/services/supabaseClient.ts` (cliente) y
  `src/services/supabaseRepository.ts` (traducción filas ↔ modelos y operaciones).
  `useCRMStore` carga desde la nube si hay configuración; si está vacía, siembra
  automáticamente los datos demo **una sola vez en la nube**.
- Configuración local: copia `.env.example` como `.env.local` y pega ahí la
  **URL** y la **clave anon/publishable** de tu proyecto (Settings → API en el panel
  de Supabase). Nunca uses la clave `service_role` en el frontend.
- Sin `.env.local` (o sin conexión), la app arranca en modo respaldo LocalStorage
  y la interfaz lo indica en la insignia superior.

### Conectar la nube con la CLI (una sola vez)

```powershell
# 1) Iniciar sesión (se abre el navegador; hazlo en TU terminal interactiva)
& "C:\Users\yoga\AppData\Local\Temp\opencode\bin\supabase.exe" login
#    (si instalas la CLI con Scoop/npm en el PATH basta: supabase login)

# 2) Crear la organización (si no tienes ninguna: `supabase orgs list`) y el proyecto
& "...\supabase.exe" orgs create "Nexo CRM"
& "...\supabase.exe" projects create nexo-crm --org-id TU-ORG-ID --db-password TU-PASSWORD --region us-east-1

# 3) Vincular este repo y aplicar el esquema EN LA NUBE
#    (en la CLI v3, `db push` sin --remote apunta al stack local de Docker)
& "...\supabase.exe" link --project-ref TU-PROYECTO-REF
& "...\supabase.exe" db push --remote

# 4) Valores para .env.local (URL y clave anon/publishable del proyecto)
& "...\supabase.exe" projects api-keys --project-ref TU-PROYECTO-REF
```

Después, al publicar en GitHub Pages hay que compilar **con** esas variables para
que queden incrustadas en el build estático:

```powershell
$env:VITE_SUPABASE_URL = "https://TU-PROYECTO.supabase.co"
$env:VITE_SUPABASE_ANON_KEY = "tu-clave-anon-o-publishable"
npm.cmd run build
npx.cmd --yes gh-pages -d dist -b gh-pages
```

> ⚠️ **Seguridad (demo):** mientras no haya login de usuarios, las políticas RLS
> permiten leer/crear/actualizar datos demo a cualquiera que tenga la clave pública.
> Sirve para aprender; para datos reales hay que activar autenticación y restringir
> las políticas a cada usuario.

## ¿Dónde se guardan los datos? ¿Cómo conservarlos y consultarlos?

- En el **LocalStorage de tu navegador**, bajo la clave `nexo-crm:v1`.
- Los datos de demostración (12 contactos, 10 conversaciones, 8 oportunidades) se cargan
  **solo la primera vez**. Al recargar, se usan **tus** cambios, nunca se reemplazan por la demo.
- Cambios que persisten: contactos creados/editados, conversaciones nuevas, mensajes
  simulados, estados/prioridades y oportunidades (incluidos sus movimientos de etapa).
- Los datos son **por navegador y por equipo**: no se sincronizan entre dispositivos.
- Para “empezar de cero” con la demo: borra el LocalStorage de este sitio
  (DevTools → Application → Local Storage → `nexo-crm:v1`) o llama `restablecerDemo()`
  de `src/services/storage.ts` desde la consola.
- Si los datos guardados alguna vez se dañan, la app **no los borra en silencio**:
  guarda una copia (`nexo-crm:v1:corrupto-<fecha>`) y te avisa en pantalla.

## ¿Cómo comprobar que funciona? (pruebas manuales de 2 minutos)

1. Abre **http://localhost:5173/** → ves el Panel con 12 contactos, 4 abiertas,
   4 pendientes, 2 resueltas, 6 oportunidades activas y su valor estimado.
2. En **Contactos**, registra uno nuevo (prueba un correo repetido: debe dar error).
   Vuelve al Panel: el total subió a 13.
3. En **Conversaciones**, abre una, cambia su estado a “Resuelta” y escribe una respuesta
   simulada. Recarga la página (F5): todo sigue igual y el Panel ya cuenta una resuelta más.
4. En **Pipeline**, mueve una oportunidad de “Nuevo prospecto” a “Ganado”.
   El Panel actualiza al instante las oportunidades activas y el valor estimado.
5. Ejecuta `npm.cmd run build`: debe terminar con “✓ built” sin errores.

## Limitaciones de esta fase (a propósito)

- **Datos demo compartidos sin login:** con Supabase conectado todos los visitantes
  ven los mismos datos ficticios; sin conexión, cada navegador usa su LocalStorage.
- **Canales simulados:** WhatsApp/Instagram/Facebook/Telegram/correo no se conectan a nada.
- **Sin autenticación:** cualquiera con acceso a este navegador ve los datos.
- **Sin borrar registros** (contactos/conversaciones/oportunidades): fuera del alcance de esta fase.
- Una sola moneda (MXN) y sin reportes exportables.

## ¿Qué se agregará en fases posteriores?

- Autenticación de usuarios y políticas RLS por usuario sobre Supabase (la base
  ya es Supabase; hoy usa políticas demo para usuarios anónimos).
- Credenciales de producción de WhatsApp/Facebook/Instagram/Telegram y correo real
  transaccional (los endpoints y la UI ya están construidos; falta cargar las claves
  de tus apps de Meta/Telegram en Vercel y, para correo, un proveedor SMTP/Resend).
- Automatizaciones con n8n y agentes de IA y autenticación de usuarios — **nada de
  esto existe aún** y la interfaz actual tampoco finge que exista.

### Publicación en GitHub Pages (ya configurada)

El repositorio es público y la página se sirve desde la rama `gh-pages`.
Para publicar una actualización después de cambiar código:

```powershell
git add -A
git commit -m "Descripción del cambio"
git push
npm.cmd run build
npx.cmd --yes gh-pages -d dist -b gh-pages
```

En 1–2 minutos la nueva versión estará en https://carusso-1.github.io/nexo-crm/
(un cambio de `vite.config.ts` con `base: './'` hace que el mismo build funcione
en local y en la subruta de Pages).
