import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { notificarCambioOfertas } from '../services/postulacionesService';

const servicios = { empleos: 'Empleos y postulaciones', usuarios: 'Perfil, CV y notificaciones', recomendaciones: 'Recomendaciones', chatbot: 'Chatbot' };

export default function DisponibilidadServicios() {
  const [caidos, setCaidos] = useState([]);
  useEffect(() => {
    let vigente = true, ocupado = false, reloj = null;
    const fallos = new Map(), controladores = new Set();
    const consultar = async () => {
      if (!vigente || ocupado || document.visibilityState === 'hidden') return;
      ocupado = true;
      try {
        const resultados = await Promise.all(Object.keys(servicios).map(async clave => {
          const controlador = new AbortController(); controladores.add(controlador);
          const limite = window.setTimeout(() => controlador.abort(), 6000);
          try {
            const respuesta = await fetch(`/health/${clave}`, { signal: controlador.signal, cache: 'no-store', credentials: 'omit' });
            return [clave, respuesta.ok && (await respuesta.text()).trim() === 'Healthy'];
          } catch { return [clave, false]; }
          finally { window.clearTimeout(limite); controladores.delete(controlador); }
        }));
        if (!vigente) return;
        for (const [clave, disponible] of resultados) {
          const anterior = fallos.get(clave) || 0;
          fallos.set(clave, disponible ? 0 : anterior + 1);
          if (disponible && anterior >= 2) {
            window.dispatchEvent(new CustomEvent('recursiva:servicio-recuperado', { detail: { servicio: clave } }));
            if (clave === 'empleos' || clave === 'recomendaciones' || clave === 'usuarios') notificarCambioOfertas('servicio-recuperado');
          }
        }
        const actuales = [...fallos].filter(([, cantidad]) => cantidad >= 2).map(([clave]) => clave);
        setCaidos(prev => prev.join('|') === actuales.join('|') ? prev : actuales);
      } finally {
        ocupado = false;
        if (vigente && document.visibilityState !== 'hidden') reloj = window.setTimeout(consultar, [...fallos.values()].some(x => x > 0) ? 10000 : 30000);
      }
    };
    const reanudar = () => {
      window.clearTimeout(reloj);
      if (document.visibilityState !== 'hidden' && !ocupado) reloj = window.setTimeout(consultar, 0);
    };
    // La primera ejecución diferida evita la consulta abortada del montaje doble en StrictMode.
    reloj = window.setTimeout(consultar, 0);
    document.addEventListener('visibilitychange', reanudar);
    window.addEventListener('online', reanudar);
    return () => {
      vigente = false; window.clearTimeout(reloj); controladores.forEach(c => c.abort());
      document.removeEventListener('visibilitychange', reanudar); window.removeEventListener('online', reanudar);
    };
  }, []);
  if (!caidos.length) return null;
  return <div role="status" className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900"><AlertCircle size={16} className="shrink-0"/><span><strong>Disponibilidad limitada:</strong> {caidos.map(x => servicios[x]).join(' · ')}. El resto del portal sigue disponible; se comprobará la conexión automáticamente.</span></div>;
}
