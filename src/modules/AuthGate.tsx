import { useState } from 'react';

interface Props {
  onIniciar: (correo: string, contrasena: string) => Promise<string | null>;
  onRegistrarse: (datos: {
    nombre: string;
    empresa: string;
    correo: string;
    contrasena: string;
  }) => Promise<string | null>;
}

/**
 * Puerta de acceso: registro e inicio de sesión con Supabase Auth.
 * Al registrarse se crea el workspace propio (con la demo de Comercial
 * Nova México) la primera vez que entra con sesión confirmada.
 */
export function AuthGate({ onIniciar, onRegistrarse }: Props) {
  const [modo, setModo] = useState<'entrar' | 'registro'>('entrar');
  const [nombre, setNombre] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'info'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensaje(null);
    setEnviando(true);
    try {
      if (modo === 'entrar') {
        const error = await onIniciar(correo, contrasena);
        if (error) setMensaje({ tipo: 'error', texto: error });
      } else {
        const resultado = await onRegistrarse({ nombre, empresa, correo, contrasena });
        if (resultado) {
          setMensaje({
            tipo: resultado.startsWith('Cuenta creada') ? 'info' : 'error',
            texto: resultado,
          });
        }
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="loading-screen auth-screen">
      <div className="panel auth-card">
        <div className="brand brand-dark">
          <span className="brand-mark" aria-hidden="true">N</span>
          <div>
            <strong>NEXO</strong>
            <span className="brand-sub brand-sub-dark">AI Operations Hub · 2.0</span>
          </div>
        </div>

        <div className="tabs" role="tablist" aria-label="Acceso">
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'entrar'}
            className={`tab-btn${modo === 'entrar' ? ' tab-active' : ''}`}
            onClick={() => { setModo('entrar'); setMensaje(null); }}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'registro'}
            className={`tab-btn${modo === 'registro' ? ' tab-active' : ''}`}
            onClick={() => { setModo('registro'); setMensaje(null); }}
          >
            Crear cuenta
          </button>
        </div>

        <form onSubmit={(e) => void enviar(e)} className="form">
          {modo === 'registro' && (
            <>
              <label className="field">
                <span className="field-label">Tu nombre</span>
                <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} required placeholder="Ej. María López" autoComplete="name" />
              </label>
              <label className="field">
                <span className="field-label">Nombre de tu empresa</span>
                <input className="input" value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Comercial Nova México" />
                <span className="muted small">Si lo dejas vacío creamos un workspace demo de Comercial Nova México.</span>
              </label>
            </>
          )}
          <label className="field">
            <span className="field-label">Correo electrónico</span>
            <input className="input" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} required placeholder="tu@empresa.com" autoComplete="email" />
          </label>
          <label className="field">
            <span className="field-label">Contraseña</span>
            <input className="input" type="password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} required minLength={6} placeholder="Mínimo 6 caracteres" autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} />
          </label>

          {mensaje && (
            <div className={mensaje.tipo === 'error' ? 'alert-inline alert-inline-error' : 'alert-inline alert-inline-info'} role="alert">
              {mensaje.texto}
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={enviando}>
            {enviando ? 'Procesando…' : modo === 'entrar' ? 'Entrar al CRM' : 'Crear mi cuenta'}
          </button>
        </form>

        <p className="muted small center">
          Tu información queda aislada en tu propio workspace (Supabase + Row Level Security).
        </p>
      </div>
    </div>
  );
}
