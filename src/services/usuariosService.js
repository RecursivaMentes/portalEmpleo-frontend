import { crearClienteHttp, conBloqueoSesion } from './clienteHttp';

// En desarrollo se utiliza el mismo origen y el proxy de Vite, también para la cookie JWT.
const API_URL = import.meta.env.DEV ? '' : import.meta.env.VITE_USUARIOS_API_URL;

let usuarioIdEnMemoria = null;
window.addEventListener('recursiva:sesion-vencida', () => {
  if (!usuarioIdEnMemoria) return;
  usuarioIdEnMemoria = null;
  window.dispatchEvent(new Event('auth-changed'));
});

export const obtenerUsuarioIdActual = () => usuarioIdEnMemoria;

// Todas las peticiones con `api` incluirán las cookies automáticamente
export const api = crearClienteHttp(API_URL);

export function interpretarError(error, mensaje) {
  if (!error.response) {
    return new Error('No se pudo conectar con el servidor. Revisá la conexión e intentá nuevamente.');
  }
  const data = error.response.data;
  const detalle = data?.errors;
  const campos = detalle && typeof detalle === 'object'
    ? Object.fromEntries(
        Object.entries(detalle).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(' ') : String(v)])
      )
    : {};
  const resultado = new Error(data?.message || data?.mensaje || data?.title || mensaje);
  resultado.campos = campos;
  resultado.status = error.response.status;
  return resultado;
}

export const iniciarSesion = async (usuario) => {
  try {
    const { data } = await conBloqueoSesion(() => api.post('/api/auth/login', usuario));
    //ID en memoria antes de disparar 'auth-changed'
    await obtenerDatosPersonales();
    window.dispatchEvent(new Event('auth-changed'));

    return data;
  } catch (error) {
    throw interpretarError(error, 'No se pudo iniciar sesión.');
  }
};

export const cerrarSesion = async () => {
  try {
    await conBloqueoSesion(() => api.post('/api/auth/logout'));
    usuarioIdEnMemoria = null;
    window.dispatchEvent(new Event('auth-changed'));
  } catch (error) {
    throw interpretarError(error, 'No se pudo cerrar la sesión. Volvé a intentarlo.');
  }
};

// Alias por si algún componente nuevo de main importa este nombre
export const cerrarSesionUsuario = cerrarSesion;

export const registrarse = async (datos) => {
  try {
    const { data } = await api.post('/api/auth/register', datos);
    return data;
  } catch (error) {
    throw interpretarError(error, 'No se pudo completar el registro.');
  }
};

export const obtenerDatosPersonales = async (signal) => {
  try {
    const { data } = await api.get('/api/auth/profile', { signal, timeout: 8000 });
    if (signal?.aborted) throw new DOMException('Consulta cancelada', 'AbortError');
    // No registrar datos personales en la consola.
    
    usuarioIdEnMemoria = data?.id ?? null;
    return data;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error.response?.status === 401) {
      usuarioIdEnMemoria = null;
      throw interpretarError(error, 'La sesión venció. Volvé a iniciar sesión.');
    }
    throw interpretarError(error, 'No se pudieron obtener tus datos personales.');
  }
};

export const actualizarDatosPersonales = async (datos) => {
  try {
    const { data } = await api.put('/api/auth/profile', datos);
    return data;
  } catch (error) {
    if (error.response?.status === 401) {
      throw new Error('La sesión venció. Volvé a iniciar sesión.');
    }
    throw interpretarError(error, 'No se pudieron guardar los cambios.');
  }
};

export async function cambiarContrasena(datos) {
  try {
    const { data } = await api.put('/api/auth/change-password', datos);
    usuarioIdEnMemoria = null;
    window.dispatchEvent(new Event('auth-changed'));
    return data;
  } catch (error) {
    if (error.response?.status === 401) {
      throw new Error('La sesión venció. Volvé a iniciar sesión.');
    }
    if (error.response) throw interpretarError(error, 'No se pudo cambiar la contraseña.');
    throw new Error(error.message || 'No se pudo conectar con el servidor.');
  }
}

export async function solicitarRecuperacion(email) {
  try {
    const { data } = await api.post('/api/auth/forgot-password', { email });
    return data;
  } catch (error) {
    if (error.response) throw interpretarError(error, 'No se pudo solicitar la recuperación.');
    throw new Error('No se pudo conectar con el servidor.');
  }
}

export async function restablecerContrasena(datos) {
  try {
    const { data } = await api.post('/api/auth/reset-password', datos);
    return data;
  } catch (error) {
    if (error.response) throw interpretarError(error, 'No se pudo restablecer la contraseña.');
    throw new Error('No se pudo conectar con el servidor.');
  }
}
