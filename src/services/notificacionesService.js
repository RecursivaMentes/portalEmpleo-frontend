import axios from 'axios';
import { api, interpretarError } from './usuariosService';

async function ejecutar(operacion, mensaje) {
  try {
    return await operacion();
  } catch (error) {
    if (axios.isCancel(error) || !axios.isAxiosError(error)) throw error;
    throw interpretarError(error, mensaje);
  }
}

export const obtenerNotificaciones = (soloNoLeidas = false, signal) =>
  ejecutar(async () => {
    const { data } = await api.get('/api/notificaciones', {
      params: { soloNoLeidas }, signal,
    });
    if (!Array.isArray(data) || data.some(n => !n ||
      typeof n.id !== 'string' || typeof n.mensaje !== 'string' ||
      typeof n.leido !== 'boolean')) {
      throw new Error('La respuesta de notificaciones no es válida.');
    }
    return data;
  }, 'No se pudieron obtener las notificaciones.');

export const contarNotificacionesNoLeidas = (signal) =>
  ejecutar(async () => {
    const { data } = await api.get('/api/notificaciones/no-leidas/count', { signal });
    if (!Number.isInteger(data?.cantidad) || data.cantidad < 0) {
      throw new Error('El contador de notificaciones no es válido.');
    }
    return data.cantidad;
  }, 'No se pudo obtener el contador de notificaciones.');

export const marcarNotificacionComoLeida = (id, signal) =>
  ejecutar(async () => {
    const { data } = await api.patch(`/api/notificaciones/${encodeURIComponent(id)}/leer`, undefined, { signal });
    return data;
  }, 'No se pudo marcar la notificación como leída.');

export const marcarTodasComoLeidas = (signal) =>
  ejecutar(async () => {
    const { data } = await api.patch('/api/notificaciones/leer-todas', undefined, { signal });
    return data;
  }, 'No se pudieron marcar todas como leídas.');
