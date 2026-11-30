import axios from 'axios';

const authBase = import.meta.env.DEV ? '' : import.meta.env.VITE_USUARIOS_API_URL;
const auth = axios.create({ baseURL: authBase, withCredentials: true, timeout: 8000 });
let renovacion = null;
let epoca = 0;
let colaSesion = Promise.resolve();
window.addEventListener('auth-changed', () => { epoca++; });

// Web Locks coordina pestañas del mismo origen. La cola también serializa dentro de una pestaña.
export function conBloqueoSesion(operacion) {
  const ejecutar = () => navigator.locks?.request
    ? navigator.locks.request('recursiva-sesion', operacion) : operacion();
  const tarea = colaSesion.then(ejecutar, ejecutar);
  colaSesion = tarea.catch(() => {});
  return tarea;
}
async function perfilVigente() {
  try { await auth.get('/api/auth/profile'); return true; }
  catch (error) { if (error.response?.status === 401) return false; throw error; }
}
export function renovarSesion() {
  if (renovacion) return renovacion;
  const actual = epoca;
  renovacion = conBloqueoSesion(async () => {
    if (actual !== epoca) return false;
    // Otra pestaña puede haber renovado mientras esperábamos.
    if (await perfilVigente()) return "vigente";
    try {
      await auth.post('/api/auth/refresh');
      if (actual !== epoca) return false;
      window.dispatchEvent(new Event('recursiva:sesion-renovada'));
      return "renovada";
    } catch (error) {
      if (error.response?.status === 409 && error.response?.data?.codigoError === 'RENOVACION_EN_CURSO') {
        await new Promise(resolve => window.setTimeout(resolve, 350));
        if (await perfilVigente()) return "vigente";
        throw error;
      }
      if (error.response?.status === 401) {
        if (actual === epoca) window.dispatchEvent(new Event('recursiva:sesion-vencida'));
        return false;
      }
      throw error; // No cerrar sesión por red caída, 429 o 503.
    }
  }).finally(() => { renovacion = null; });
  return renovacion;
}
const sinRenovacion = url => /\/api\/auth\/(login|logout|refresh|register|forgot-password|reset-password)(?:[/?]|$)/.test(String(url || ''));
export const crearClienteHttp = (baseURL) => {
  const cliente = axios.create({ baseURL, withCredentials: true });
  cliente.interceptors.request.use(config => { config._epocaSesion ??= epoca; return config; });
  cliente.interceptors.response.use(respuesta => respuesta, async error => {
    const config = error.config;
    if (error.response?.status !== 401 || !config || config._renovada || config.signal?.aborted ||
        config._epocaSesion !== epoca || sinRenovacion(config.url)) throw error;
    const estado = await renovarSesion();
    if (!estado || config.signal?.aborted || config._epocaSesion !== epoca) throw error;
    if (estado !== 'renovada' && !['get','head','options'].includes(String(config.method).toLowerCase())) throw error;
    config._renovada = true;
    return cliente.request(config);
  });
  return cliente;
};
export const clienteHttp = crearClienteHttp();

// Para los GET existentes de recomendaciones, sin reemplazar su formato de respuesta.
export async function fetchConSesion(url, opciones = {}) {
  const actual = epoca;
  const respuesta = await fetch(url, opciones);
  if (respuesta.status !== 401 || opciones.signal?.aborted || actual !== epoca) return respuesta;
  if (!await renovarSesion() || opciones.signal?.aborted || actual !== epoca) return respuesta;
  return fetch(url, opciones);
}
