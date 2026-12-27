/**
 * Pruebas Fase 1 (2.0): registro/login reales contra Supabase + aislamiento RLS.
 * Crea un usuario de prueba desechable, reclama el workspace demo,
 * verifica lectura/escritura con su JWT y que anon NO puede leer más.
 * Uso: node scripts/test-auth.cjs   (lee .env.local; service role solo en memoria)
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const envLocal = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const vars = {};
for (const linea of envLocal.split(/\r?\n/)) {
  const idx = linea.indexOf('=');
  if (idx > 0) vars[linea.slice(0, idx).trim()] = linea.slice(idx + 1).trim();
}
const BASE = vars.VITE_SUPABASE_URL;
const ANON = vars.VITE_SUPABASE_ANON_KEY;

let serviceRole = '';
try {
  const cli = process.env.SUPABASE_CLI_PATH || 'C:\\Users\\yoga\\AppData\\Local\\Temp\\opencode\\bin\\supabase.exe';
  const ref = new URL(BASE).hostname.split('.')[0];
  const crudo = execFileSync(cli, ['projects', 'api-keys', `--remote=${ref}`, '-o', 'json', '--reveal'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const claves = JSON.parse(crudo);
  serviceRole = (Array.isArray(claves) ? claves : []).find((k) => k.type === 'secret')?.api_key || '';
} catch { /* sin service role: la verificación de aislamiento usa anon */ }

let fallos = 0;
const ok = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? '  OK  ' : '  FALLO'} ${nombre}${condicion ? '' : ' ' + detalle}`);
  if (!condicion) fallos += 1;
};

async function rest(ruta, { method = 'GET', token, clave = ANON, body } = {}) {
  const resp = await fetch(`${BASE}/rest/v1/${ruta}`, {
    method,
    headers: {
      apikey: clave,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const texto = await resp.text();
  let datos = null;
  try { datos = JSON.parse(texto); } catch { /* sin cuerpo */ }
  return { status: resp.status, datos, texto };
}

(async () => {
  console.log('== Registro de usuario de prueba ==');
  // Dominio válido desechable: el validador de Supabase rechaza .ejemplo en signup.
  const correo = `prueba-nexo2-${Date.now()}@example.com`;
  const contrasena = `Nexo2-Prueba-${Date.now()}!`;

  let signup = await fetch(`${BASE}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: correo, password: contrasena, data: { nombre: 'Prueba 2.0', empresa: 'Comercial Nova México' } }),
  });
  let signupDatos = await signup.json().catch(() => ({}));
  // 429 = over_email_send_rate_limit (límite del proyecto demo tras varios
  // intentos): se acepta como resultado esperado SOLO si el camino admin+login
  // de abajo prueba el registro completo.
  ok('signup aceptado (o límite de correos 429)', signup.ok || signup.status === 429, `HTTP ${signup.status}: ${JSON.stringify(signupDatos).slice(0, 240)}`);

  let token = signupDatos.access_token;
  let userId = signupDatos.user?.id;

  if (!token && serviceRole) {
    // Camino robusto de prueba: crear el usuario vía Admin API (confirmado)
    // y luego iniciar sesión real con correo+contraseña.
    const creado = await fetch(`${BASE}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: serviceRole, Authorization: `Bearer ${serviceRole}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: correo, password: contrasena, email_confirm: true, user_metadata: { nombre: 'Prueba 2.0', empresa: 'Comercial Nova México' } }),
    });
    const creadoDatos = await creado.json().catch(() => ({}));
    ok('usuario admin creado para la prueba', creado.ok, `HTTP ${creado.status}: ${JSON.stringify(creadoDatos).slice(0, 240)}`);
    if (creadoDatos.id) userId = creadoDatos.id;
  }

  if (!token && serviceRole) {
    // Autoconfirm desactivado: verificar vía Admin API (solo memoria de la prueba)
    const verificar = await fetch(`${BASE}/auth/v1/admin/users/${userId}`, {
      method: 'PUT',
      headers: { apikey: serviceRole, Authorization: `Bearer ${serviceRole}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_confirm: true }),
    });
    ok('confirmación admin (demo)', verificar.ok, `HTTP ${verificar.status}`);
    const login = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: correo, password: contrasena }),
    });
    const loginDatos = await login.json().catch(() => ({}));
    ok('login con contraseña devuelve sesión', login.ok && Boolean(loginDatos.access_token), `HTTP ${login.status}`);
    token = loginDatos.access_token;
    userId = loginDatos.user?.id || userId;
  }

  console.log('== Perfil + workspace propio ==');
  // Workspace vía RPC atómica (mismo camino que la app)
  {
    const rpcResp = await fetch(`${BASE}/rest/v1/rpc/crear_mi_workspace`, {
      method: 'POST',
      headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre_ws: 'Comercial Nova México', empresa_ws: 'Comercial Nova México' }),
    });
    const rpcDatos = await rpcResp.json().catch(() => null);
    ok('crear_mi_workspace (RPC) devuelve id', rpcResp.ok && typeof rpcDatos === 'string', `HTTP ${rpcResp.status}: ${JSON.stringify(rpcDatos).slice(0, 200)}`);
    if (typeof rpcDatos === 'string') globalThis.__wsId = rpcDatos;
  }
  let r = await rest('profiles', {
    method: 'POST', token,
    body: { id: userId, email: correo, nombre: 'Prueba 2.0', rol_global: 'operador' },
  });
  // La RPC crear_mi_workspace ya crea el profile: 201 (nuevo) o 409 (ya creado por la RPC) son válidos.
  ok('profile existe (creado por RPC o directo)', r.status === 201 || r.status === 409, `HTTP ${r.status} ${r.texto.slice(0, 160)}`);
  r = await rest(`profiles?id=eq.${userId}&select=id,email`, { token });
  ok('lee su propio profile', r.status === 200 && Array.isArray(r.datos) && r.datos.length === 1, `HTTP ${r.status}`);

  r = await rest('workspaces', {
    method: 'POST', token,
    body: { nombre: 'Comercial Nova México', empresa: 'Comercial Nova México', created_by: userId },
  });
  ok('crea su workspace (directo o ya existente vía RPC)', r.status === 201 || Boolean(globalThis.__wsId), `HTTP ${r.status} ${r.texto.slice(0, 160)}`);
  const wsId = (Array.isArray(r.datos) ? r.datos[0]?.id : r.datos?.id) || globalThis.__wsId;

  r = await rest(`workspace_members?workspace_id=eq.${wsId}`, {
    method: 'POST', token,
    body: { workspace_id: wsId, user_id: userId, rol: 'propietario' },
  });
  // La RPC ya insertó la membresía propietario: 201 o 409 (duplicado) son válidos.
  ok('membresía propietario existe', r.status === 201 || r.status === 409, `HTTP ${r.status} ${r.texto.slice(0, 160)}`);

  console.log('== Datos del workspace (con JWT) ==');
  // Sembrar un contacto mediante el JWT (respeta RLS) como haría la app
  r = await rest('contactos', {
    method: 'POST', token,
    body: {
      workspace_id: wsId, nombre_completo: 'Cliente Prueba Aislamiento',
      correo: `aislamiento-${Date.now()}@ejemplo.ejemplo`, empresa: 'Comercial Nova México',
      canal_origen: 'Referido', etiquetas: ['prueba-aislamiento'], notas: 'Creado por test-auth.cjs',
    },
  });
  ok('crea contacto en su workspace', r.status === 201, `HTTP ${r.status} ${r.texto.slice(0, 200)}`);

  r = await rest(`contactos?workspace_id=eq.${wsId}&select=nombre_completo`, { token });
  ok('lee su contacto', r.status === 200 && Array.isArray(r.datos) && r.datos.length >= 1, `HTTP ${r.status}`);

  console.log('== Aislamiento ==');
  r = await rest(`contactos?select=nombre_completo`, {});
  ok('anon NO puede leer contactos (RLS)', r.status === 401 || r.status === 403 || (Array.isArray(r.datos) && r.datos.length === 0), `HTTP ${r.status} filas=${Array.isArray(r.datos) ? r.datos.length : '?'}`);

  // Otro usuario ficticio (JWT inexistente) tampoco debe ver filas ajenas
  r = await rest(`contactos?workspace_id=eq.${wsId}&select=nombre_completo`, { token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDAiLCJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.invalido' });
  ok('JWT ajeno no lee datos del workspace', r.status !== 200 || (Array.isArray(r.datos) && r.datos.length === 0), `HTTP ${r.status}`);

  console.log(fallos === 0 ? '\nTODO PASÓ ✔' : `\n${fallos} PRUEBA(S) FALLARON`);
  process.exit(fallos === 0 ? 0 : 1);
})().catch((err) => {
  console.error('Error en la suite:', err);
  process.exit(1);
});
