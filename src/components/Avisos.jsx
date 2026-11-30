import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, Sparkles, MinusCircle, Bell, X } from 'lucide-react';

const criterios = {
  notificacion: { duracion: 5000, icono: Bell, borde: 'border-primary-200', color: 'text-primary-600' },
  exito: { duracion: 3000, icono: CheckCircle2, borde: 'border-emerald-200', color: 'text-emerald-600' },
  info: { duracion: 4000, icono: Info, borde: 'border-sky-200', color: 'text-sky-700' },
  advertencia: { duracion: 7000, icono: AlertTriangle, borde: 'border-amber-300', color: 'text-amber-700' },
  error: { duracion: 8000, icono: AlertCircle, borde: 'border-red-300', color: 'text-red-600' },
  ia: { duracion: 5000, icono: Sparkles, borde: 'border-violet-200', color: 'text-violet-700' },
  neutro: { duracion: 3000, icono: MinusCircle, borde: 'border-slate-300', color: 'text-slate-600' },
};

function AvisoIndividual({ aviso, onCerrar }) {
  const criterio = criterios[aviso.tipo];
  const Icono = criterio.icono;
  const temporizador = useRef(null);
  const restante = useRef(criterio.duracion);
  const inicio = useRef(0);
  const pausas = useRef(new Set());
  const iniciar = useCallback(() => {
    if (pausas.current.size || temporizador.current !== null) return;
    inicio.current = performance.now();
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      onCerrar(aviso.id);
    }, Math.max(0, restante.current));
  }, [aviso.id, onCerrar]);
  useEffect(() => {
    restante.current = aviso.duracion || criterio.duracion;
    iniciar();
    return () => { window.clearTimeout(temporizador.current); temporizador.current = null; };
  }, [aviso.duracion, criterio.duracion, iniciar]);
  function pausar(motivo) {
    pausas.current.add(motivo);
    if (temporizador.current !== null) {
      window.clearTimeout(temporizador.current);
      temporizador.current = null;
      restante.current = Math.max(0, restante.current - (performance.now() - inicio.current));
    }
  }
  function reanudar(motivo) {
    pausas.current.delete(motivo);
    iniciar();
  }
  return <div role={['error', 'advertencia'].includes(aviso.tipo) ? 'alert' : 'status'}
    onMouseEnter={() => pausar('cursor')} onMouseLeave={() => reanudar('cursor')}
    onFocusCapture={() => pausar('foco')} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) reanudar('foco'); }}
    className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 text-sm text-slate-800 shadow-lg ${criterio.borde}`}>
    <Icono size={20} className={`mt-0.5 shrink-0 ${criterio.color}`}/>
    <div className="min-w-0 flex-1 break-words font-medium">{aviso.titulo && <p className="font-bold">{aviso.titulo}</p>}<p>{aviso.mensaje}</p>{aviso.abrirNotificaciones && <button type="button" className="mt-2 text-primary-700 font-semibold underline cursor-pointer" onClick={() => { window.dispatchEvent(new Event('recursiva:abrir-notificaciones')); onCerrar(aviso.id); }}>Ver notificaciones</button>}</div>
    <button type="button" aria-label="Cerrar aviso" className="cursor-pointer rounded text-slate-500 hover:text-slate-800 focus-visible:outline-primary-500" onClick={() => onCerrar(aviso.id)}><X size={18}/></button>
  </div>;
}

export default function AvisosGlobales() {
  const [avisos, setAvisos] = useState([]);
  const proximo = useRef(0);
  const cerrar = useCallback(id => setAvisos(actual => actual.filter(a => a.id !== id)), []);
  useEffect(() => {
    function mostrar(evento) {
      const mensaje = evento.detail?.mensaje;
      if (typeof mensaje !== 'string' || !mensaje.trim()) return;
      const tipo = Object.hasOwn(criterios, evento.detail?.tipo) ? evento.detail.tipo : 'info';
      const aviso = { id: ++proximo.current, mensaje, tipo, titulo: evento.detail?.titulo, duracion: evento.detail?.duracion, abrirNotificaciones: evento.detail?.abrirNotificaciones };
      setAvisos(actual => actual.some(a => a.mensaje === mensaje && a.tipo === tipo) ? actual : [...actual, aviso]);
    }
    window.addEventListener('recursiva:aviso', mostrar);
    return () => window.removeEventListener('recursiva:aviso', mostrar);
  }, []);
  if (!avisos.length) return null;
  return <div aria-label="Avisos" className="pointer-events-none fixed right-3 top-20 z-[200] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2 sm:right-5">
    {avisos.slice(0, 3).map(aviso => <AvisoIndividual key={aviso.id} aviso={aviso} onCerrar={cerrar}/>)}
  </div>;
}
