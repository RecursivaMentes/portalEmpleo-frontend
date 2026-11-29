$ErrorActionPreference = 'Stop'
$root = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw 'Ejecutar dentro del repositorio frontend.' }
$branch = git branch --show-current
if ($branch -ne 'beizo-frontend') { throw 'La rama activa debe ser beizo-frontend.' }
$remote = git remote get-url origin
if ($remote -notmatch 'portalEmpleo-frontend(?:\.git)?$') { throw 'Repositorio incorrecto.' }
Set-Location $PSScriptRoot
$component = 'src/components/Notificaciones.jsx'
$service = 'src/services/notificacionesService.js'
foreach ($file in @($component,$service)) {
    if (!(Test-Path $file)) { throw "No existe $file" }
    $changes = git status --porcelain -- $file
    if ($changes) { throw "Hay cambios locales en $file. Revisarlos antes de ejecutar." }
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
$serviceCode = @'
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
'@
$componentCode = @'
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Bell, CheckCheck, Check, RefreshCw, LoaderCircle, BriefcaseBusiness,
  Sparkles, MessageCircle, Info, AlertCircle, BellOff, X } from 'lucide-react';
import { obtenerNotificaciones, contarNotificacionesNoLeidas,
  marcarNotificacionComoLeida, marcarTodasComoLeidas } from '../services/notificacionesService';

const tipos = {
  Postulacion: { icono: BriefcaseBusiness, nombre: 'Postulación', color: 'bg-emerald-100 text-emerald-700' },
  Recomendacion: { icono: Sparkles, nombre: 'Recomendación', color: 'bg-violet-100 text-violet-700' },
  Mensaje: { icono: MessageCircle, nombre: 'Mensaje', color: 'bg-sky-100 text-sky-700' },
  Sistema: { icono: Info, nombre: 'Sistema', color: 'bg-slate-100 text-slate-600' },
};
function formatearFecha(fecha) {
  if (!fecha) return '';
  const valor = new Date(fecha);
  return Number.isNaN(valor.getTime()) ? '' : valor.toLocaleString('es-AR', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}
function SkeletonNotificaciones() {
  return <div role="status" aria-label="Cargando notificaciones" className="animate-pulse divide-y divide-slate-100">
    {Array.from({ length: 3 }, (_, i) => <div key={i} className="flex gap-3 p-4">
      <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200"/>
      <div className="flex-1 space-y-2"><div className="h-3 w-1/3 rounded bg-slate-200"/>
        <div className="h-3 w-full rounded bg-slate-100"/><div className="h-3 w-2/3 rounded bg-slate-100"/></div>
    </div>)}
  </div>;
}
export default function Notificaciones() {
  const [abierto, setAbierto] = useState(false);
  const [noLeidas, setNoLeidas] = useState(0);
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [consultado, setConsultado] = useState(false);
  const [error, setError] = useState('');
  const [errorAccion, setErrorAccion] = useState('');
  const [procesando, setProcesando] = useState(null);
  const [actualizando, setActualizando] = useState(false);
  const menuRef = useRef(null), campanaRef = useRef(null), consultaRef = useRef(null), accionRef = useRef(null);
  const abiertoRef = useRef(false), montadoRef = useRef(false), consultadoRef = useRef(false);
  const panelId = useId();

  const actualizar = useCallback(async () => {
    if (!montadoRef.current || document.visibilityState === 'hidden' || consultaRef.current || accionRef.current) return;
    const controlador = new AbortController();
    consultaRef.current = controlador;
    const consultarLista = abiertoRef.current;
    if (consultarLista && !consultadoRef.current) setCargando(true);
    setActualizando(true);
    try {
      if (consultarLista) {
        const datos = await obtenerNotificaciones(false, controlador.signal);
        if (controlador.signal.aborted) return;
        setLista(datos);
        setNoLeidas(datos.filter(n => !n.leido).length);
        consultadoRef.current = true;
        setConsultado(true);
      } else {
        const cantidad = await contarNotificacionesNoLeidas(controlador.signal);
        if (controlador.signal.aborted) return;
        setNoLeidas(cantidad);
      }
      setError('');
    } catch (err) {
      if (!controlador.signal.aborted) setError(err.message || 'No se pudieron consultar las notificaciones.');
    } finally {
      if (consultaRef.current === controlador) {
        consultaRef.current = null;
        if (montadoRef.current) { setCargando(false); setActualizando(false); }
      }
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    const recuperarVisibilidad = () => {
      if (document.visibilityState === 'visible') actualizar();
      else {
        consultaRef.current?.abort(); consultaRef.current = null;
        setCargando(false); setActualizando(false);
      }
    };
    actualizar();
    const intervalo = window.setInterval(actualizar, 30000);
    document.addEventListener('visibilitychange', recuperarVisibilidad);
    window.addEventListener('focus', recuperarVisibilidad);
    return () => {
      montadoRef.current = false;
      window.clearInterval(intervalo);
      consultaRef.current?.abort(); accionRef.current?.abort();
      consultaRef.current = null; accionRef.current = null;
      document.removeEventListener('visibilitychange', recuperarVisibilidad);
      window.removeEventListener('focus', recuperarVisibilidad);
    };
  }, [actualizar]);

  const cerrar = useCallback((devolverFoco = false) => {
    abiertoRef.current = false; setAbierto(false);
    consultaRef.current?.abort(); consultaRef.current = null;
    setCargando(false); setActualizando(false);
    if (devolverFoco) campanaRef.current?.focus();
    actualizar();
  }, [actualizar]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = e => { if (!menuRef.current?.contains(e.target)) cerrar(); };
    const escapar = e => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(true); } };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', escapar);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', escapar);
    };
  }, [abierto, cerrar]);

  function alternarMenu() {
    if (abiertoRef.current) { cerrar(); return; }
    consultaRef.current?.abort(); consultaRef.current = null;
    abiertoRef.current = true; setAbierto(true); setErrorAccion('');
    setCargando(false); setActualizando(false); actualizar();
  }

  async function marcarLeidas(notificacion = null) {
    if (accionRef.current || notificacion?.leido) return;
    consultaRef.current?.abort(); consultaRef.current = null;
    setCargando(false); setActualizando(false); setErrorAccion('');
    const controlador = new AbortController();
    accionRef.current = controlador;
    setProcesando(notificacion?.id || 'todas');
    try {
      if (notificacion) await marcarNotificacionComoLeida(notificacion.id, controlador.signal);
      else await marcarTodasComoLeidas(controlador.signal);
      if (controlador.signal.aborted) return;
      setLista(prev => prev.map(n => !notificacion || n.id === notificacion.id ? { ...n, leido: true } : n));
      setNoLeidas(prev => notificacion ? Math.max(0, prev - 1) : 0);
    } catch (err) {
      if (!controlador.signal.aborted) setErrorAccion(err.message || 'No se pudo completar la operación.');
    } finally {
      if (accionRef.current === controlador) {
        accionRef.current = null;
        if (montadoRef.current) { setProcesando(null); actualizar(); }
      }
    }
  }
  const ocupado = procesando !== null;

  return <div className="relative" ref={menuRef}>
    <button ref={campanaRef} type="button" aria-label={`Notificaciones${noLeidas > 0 ? `, ${noLeidas} sin leer` : ''}`}
      aria-expanded={abierto} aria-controls={abierto ? panelId : undefined}
      title={error ? 'No se pudieron actualizar las notificaciones' : 'Notificaciones'} onClick={alternarMenu}
      className={`relative inline-flex items-center rounded-xl p-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-500 ${abierto ? 'bg-primary-100 text-primary-700' : 'text-slate-600 hover:bg-primary-50 hover:text-primary-700'}`}>
      <Bell size={21}/>
      {noLeidas > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">{noLeidas > 99 ? '99+' : noLeidas}</span>}
      {error && noLeidas === 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"/>}
    </button>
    {abierto && <section id={panelId} aria-label="Panel de notificaciones" className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
      <header className="border-b border-primary-100 bg-primary-50/60 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Bell size={18} className="text-primary-600"/><h2 className="font-bold text-slate-900">Notificaciones</h2></div>
          <div className="flex items-center gap-1">
            <button type="button" title="Actualizar" aria-label="Actualizar notificaciones" disabled={actualizando || ocupado} onClick={actualizar} className="rounded-lg p-2 text-slate-500 hover:bg-primary-100 hover:text-primary-700 disabled:opacity-40 cursor-pointer"><RefreshCw size={16} className={actualizando ? 'animate-spin' : ''}/></button>
            <button type="button" aria-label="Cerrar notificaciones" onClick={() => cerrar(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 cursor-pointer"><X size={17}/></button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-600">{error ? 'Estado sin confirmar' : `${noLeidas} sin leer`}</span>
          {noLeidas > 0 && <button type="button" disabled={ocupado || cargando} onClick={() => marcarLeidas()} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            {procesando === 'todas' ? <LoaderCircle size={15} className="animate-spin"/> : <CheckCheck size={15}/>} Marcar todas como leídas</button>}
        </div>
      </header>
      {(error || errorAccion) && <div role="alert" className="m-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
        <div className="flex items-start gap-2"><AlertCircle size={16} className="shrink-0"/><span>{errorAccion || error}</span></div>
        {error && <button type="button" disabled={actualizando || ocupado} onClick={actualizar} className="mt-2 font-semibold underline cursor-pointer disabled:opacity-50">Reintentar consulta</button>}
      </div>}
      <div aria-busy={cargando} className="max-h-[min(420px,60vh)] overflow-y-auto divide-y divide-slate-100">
        {cargando ? <SkeletonNotificaciones/> : !consultado ? (!error && <p role="status" className="p-5 text-center text-sm text-slate-500">Consultando notificaciones...</p>) : lista.length === 0 && !error ?
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center"><div className="rounded-2xl bg-slate-100 p-4"><BellOff size={26} className="text-slate-400"/></div><p className="text-sm font-semibold text-slate-800">No tenés notificaciones</p><p className="text-xs text-slate-500">Las novedades de tu actividad aparecerán acá.</p></div> : lista.map(n => {
            const tipo = Object.hasOwn(tipos, n.tipo) ? tipos[n.tipo] : tipos.Sistema;
            const Icono = tipo.icono;
            return <article key={n.id} className={`flex items-start gap-3 border-l-[3px] p-3.5 transition-colors ${n.leido ? 'border-transparent bg-white' : 'border-primary-500 bg-primary-50/60'}`}>
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tipo.color}`}><Icono size={18}/></div>
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-xs font-semibold text-slate-700">{tipo.nombre}</span>{!n.leido && <span className="rounded-full bg-primary-100 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700">Nueva</span>}</div>
                <p className={`mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed ${n.leido ? 'text-slate-500' : 'font-medium text-slate-800'}`}>{n.mensaje}</p>
                {formatearFecha(n.fecha) && <time dateTime={n.fecha} className="mt-2 block text-[11px] text-slate-500">{formatearFecha(n.fecha)}</time>}
              </div>
              {!n.leido && <button type="button" title="Marcar como leída" aria-label={`Marcar como leída: ${n.mensaje}`} disabled={ocupado} onClick={() => marcarLeidas(n)} className="shrink-0 rounded-lg p-2 text-primary-700 hover:bg-primary-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">{procesando === n.id ? <LoaderCircle size={16} className="animate-spin"/> : <Check size={16}/>}</button>}
            </article>;
          })}
      </div>
      <footer className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-center text-[11px] text-slate-500">{actualizando ? 'Actualizando notificaciones...' : error ? 'No se pudo confirmar la información actualizada.' : 'Las notificaciones se actualizan automáticamente.'}</footer>
    </section>}
  </div>;
}
'@
[System.IO.File]::WriteAllText((Resolve-Path $service).Path, $serviceCode + "`n", $utf8)
[System.IO.File]::WriteAllText((Resolve-Path $component).Path, $componentCode + "`n", $utf8)
git diff --stat
Write-Host 'Cambios aplicados. Ejecutar npm.cmd run build antes de realizar commit.'

