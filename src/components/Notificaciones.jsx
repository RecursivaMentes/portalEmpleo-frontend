import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Bell, CheckCheck, Check, RefreshCw, LoaderCircle, BriefcaseBusiness,
  Target, Sparkles, FileText, UserCircle, Shield, Clock, ArrowRight, MessageCircle, Info, AlertCircle, BellOff, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { misPostulaciones, preparaciones, preparacionActiva, verSeguimientoIA, obtenerPreparacion, avisar } from '../services/postulacionesService';
import { obtenerEmpleosPorIds } from '../services/empleosService';
import { obtenerCvs } from '../services/cvsService';
import { obtenerNotificaciones,
  marcarNotificacionComoLeida, marcarTodasComoLeidas } from '../services/notificacionesService';
import { canalDisponible } from '../services/signalrService';

const tipos = {
  Postulacion: { icono: BriefcaseBusiness, nombre: 'Postulación', color: 'bg-emerald-100 text-emerald-700' },
  Recomendacion: { icono: Target, nombre: 'Recomendación', color: 'bg-sky-100 text-sky-700' },
  Mensaje: { icono: MessageCircle, nombre: 'Mensaje', color: 'bg-sky-100 text-sky-700' },
  Sistema: { icono: Info, nombre: 'Sistema', color: 'bg-slate-100 text-slate-600' },
};
// El icono representa la categoría; el tono, el resultado del evento.
const tonosEvento = {
  N01: 'bg-emerald-100 text-emerald-700', N07: 'bg-emerald-100 text-emerald-700', N08: 'bg-emerald-100 text-emerald-700',
  N02: 'bg-violet-100 text-violet-700', N12: 'bg-violet-100 text-violet-700', N13: 'bg-violet-100 text-violet-700',
  N03: 'bg-amber-100 text-amber-800', N04: 'bg-amber-100 text-amber-800', N05: 'bg-red-100 text-red-700',
  N06: 'bg-sky-100 text-sky-700', N10: 'bg-sky-100 text-sky-700', N11: 'bg-sky-100 text-sky-700', N09: 'bg-slate-100 text-slate-600', N14: 'bg-amber-100 text-amber-800',
};
const categoriasEvento = { N11: 'Seguridad', N12: 'Currículum', N13: 'Perfil laboral', N14: 'Límite diario' };
const iconosEvento = { N02: Sparkles, N03: Sparkles, N04: FileText, N10: Target, N11: Shield, N12: FileText, N13: UserCircle, N14: Clock };
const acciones = new Set(['N03', 'N04']);
const estadosPost = { N06: 'EnRevision', N07: 'Entrevista', N08: 'Aceptada', N09: 'Rechazada' };
const grupos = { N01: 'post', N02: 'post', N06: 'post', N07: 'post', N08: 'post', N09: 'post', N03: 'prep', N04: 'prep', N05: 'prep', N10: 'oferta', N12: 'cv', N14: 'cupo' };
async function consultarVigencia(lista, signal) {
  const consultas = { post: () => misPostulaciones(signal), prep: () => preparaciones(signal), oferta: () => obtenerEmpleosPorIds(lista.filter(n => n.evento === 'N10').map(n => n.referenciaId), signal), cv: () => obtenerCvs(), cupo: () => preparacionActiva(signal) };
  const claves = [...new Set(lista.map(n => grupos[n.evento]).filter(Boolean))];
  const respuestas = Object.fromEntries(await Promise.all(claves.map(async clave => {
    try { return [clave, await consultas[clave]()]; } catch { return [clave, undefined]; }
  })));
  return lista.map(n => {
    const grupo = grupos[n.evento];
    if (!grupo) return { ...n, vigencia: 'Vigente' };
    const datos = respuestas[grupo];
    if (grupo === 'cupo') {
      const cupo = datos?.cupoDiario;
      return { ...n, vigencia: cupo ? (cupo.consumidas >= cupo.limite ? 'Vigente' : 'Resuelta') : 'Sin confirmar' };
    }
    if (!n.referenciaId || !Array.isArray(datos)) return { ...n, vigencia: 'Sin confirmar' };
    const item = datos.find(x => x.id === n.referenciaId);
    if (!item) return { ...n, vigencia: 'No disponible' };
    if (grupo === 'prep') {
      if (item.estado === 'Cancelada') return { ...n, vigencia: 'No disponible' };
      if (acciones.has(n.evento)) {
        const esperado = n.evento === 'N03' ? 'PendienteAprobacion' : 'PendienteAprobacionCv';
        if (item.estado !== esperado) return { ...n, vigencia: 'Resuelta', postulacionId: item.postulacionId || null, estadoActual: item.estado };
      }
      if (n.evento === 'N05' && datos.some(x => x.empleoId === item.empleoId && x.estado === 'Enviada' && Date.parse(x.fechaActualizacion) > Date.parse(item.fechaActualizacion))) return { ...n, vigencia: 'Superada' };
    }
    if (grupo === 'post' && estadosPost[n.evento] && item.estado !== estadosPost[n.evento]) return { ...n, vigencia: 'Superada' };
    if (grupo === 'oferta' && item.fechaCierre && Date.parse(item.fechaCierre) <= Date.now()) return { ...n, vigencia: 'No disponible' };
    return { ...n, vigencia: 'Vigente' };
  });
}
function accesoNotificacion(n) {
  // La configuracion siempre se puede consultar, incluso si el cupo ya se libero.
  if (n.evento === 'N14') return ['Ver configuración', '/postulaciones/pendientes?configuracion=1'];
  if (n.vigencia === 'No disponible' || n.vigencia === 'Sin confirmar') return null;
  if (acciones.has(n.evento) && n.vigencia === 'Resuelta') {
    if (n.postulacionId) return ['Ver postulación', `/postulaciones/realizadas?postulacion=${encodeURIComponent(n.postulacionId)}`];
    return n.referenciaId ? ['Ver preparación', null, n.referenciaId] : null;
  }
  const id = typeof n.referenciaId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(n.referenciaId) ? encodeURIComponent(n.referenciaId) : null;
  if (['N01', 'N02', 'N06', 'N07', 'N08', 'N09'].includes(n.evento)) return id ? ['Ver postulación', `/postulaciones/realizadas?postulacion=${id}`] : null;
  if (['N03', 'N04'].includes(n.evento)) return id ? [n.evento === 'N04' ? 'Revisar cambios del CV' : 'Revisar propuesta', `/postulaciones/aprobaciones?preparacion=${id}`] : null;
  if (n.evento === 'N05') return id ? ['Ver preparación', null, n.referenciaId] : null;
  if (n.evento === 'N10') return id ? ['Ver oferta', `/empleos?oferta=${id}`] : null;
  if (n.evento === 'N11') return null; // Aviso informativo: no volver a cambiar la contraseña.
  if (n.evento === 'N12') return id ? ['Ver currículum', `/cvs?cv=${id}`] : null;
  if (n.evento === 'N13') return ['Ver perfil laboral', '/perfil/laboral'];

  return null;
}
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
  const navegar = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const [noLeidas, setNoLeidas] = useState(0);
  const [lista, setLista] = useState([]);
  const [filtro, setFiltro] = useState('todas');
  const [cargando, setCargando] = useState(false);
  const [consultado, setConsultado] = useState(false);
  const [error, setError] = useState('');
  const [errorAccion, setErrorAccion] = useState('');
  const [procesando, setProcesando] = useState(null);
  const [actualizando, setActualizando] = useState(false);
  const menuRef = useRef(null), campanaRef = useRef(null), consultaRef = useRef(null), accionRef = useRef(null);
  const abiertoRef = useRef(false), montadoRef = useRef(false), consultadoRef = useRef(false);
  const panelId = useId();
  const panelRef = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    const ubicar = () => {
      const campana = campanaRef.current, panel = panelRef.current;
      if (!campana || !panel) return;
      const margen = 12;
      const rect = campana.getBoundingClientRect();
      const ancho = Math.min(384, Math.max(0, document.documentElement.clientWidth - margen * 2));
      const izquierda = Math.max(margen, Math.min(rect.right - ancho, document.documentElement.clientWidth - ancho - margen));
      const arriba = Math.max(margen, Math.min(rect.bottom + 8, window.innerHeight - 160));
      Object.assign(panel.style, { width: `${ancho}px`, left: `${izquierda}px`, top: `${arriba}px`, maxHeight: `${Math.max(0, window.innerHeight - arriba - margen)}px`, visibility: 'visible' });
    };
    ubicar();
    const observador = new ResizeObserver(ubicar);
    if (campanaRef.current) observador.observe(campanaRef.current);
    const encabezado = campanaRef.current?.closest('header');
    if (encabezado) observador.observe(encabezado);
    window.addEventListener('resize', ubicar);
    window.addEventListener('scroll', ubicar, true);
    return () => { observador.disconnect(); window.removeEventListener('resize', ubicar); window.removeEventListener('scroll', ubicar, true); };
  }, [abierto]);
  const vistosRef = useRef(null);
  const mostrarNuevas = useCallback((datos) => {
    const anteriores = vistosRef.current;
    vistosRef.current = new Set(datos.map(n => n.id));
    if (!anteriores) return;
    const nuevas = datos.filter(n => !n.leido && !anteriores.has(n.id) && n.evento !== 'N01');
    if (!nuevas.length) return;
    const n = nuevas[0];
    const tipo = 'notificacion';
    window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: nuevas.length > 1 ? `${nuevas.length} nuevas notificaciones. ${n.mensaje}` : n.mensaje, tipo, titulo: 'Nueva notificación', duracion: 5000, abrirNotificaciones: true } }));
  }, []);

  const actualizar = useCallback(async () => {
    if (!montadoRef.current || document.visibilityState === 'hidden' || consultaRef.current || accionRef.current) return;
    const controlador = new AbortController();
    consultaRef.current = controlador;
    const consultarLista = abiertoRef.current;
    if (consultarLista && !consultadoRef.current) setCargando(true);
    setActualizando(true);
    try {
      if (consultarLista) {
        const originales = await obtenerNotificaciones(false, controlador.signal);
        if (!controlador.signal.aborted) mostrarNuevas(originales);
        const datos = await consultarVigencia(originales, controlador.signal);
        if (controlador.signal.aborted) return;
        await Promise.all(datos.filter(n => !n.leido && acciones.has(n.evento) && ['Resuelta', 'No disponible'].includes(n.vigencia)).map(async n => {
          try { await marcarNotificacionComoLeida(n.id, controlador.signal); n.leido = true; } catch { /* No cambiar el estado local si falla la escritura. */ }
        }));
        if (controlador.signal.aborted) return;
        setLista(datos);
        setNoLeidas(datos.filter(n => !n.leido).length);
        consultadoRef.current = true;
        setConsultado(true);
      } else {
        const datos = await obtenerNotificaciones(true, controlador.signal);
        if (controlador.signal.aborted) return;
        mostrarNuevas(datos);
        setNoLeidas(datos.filter(n => !n.leido).length);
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
  }, [mostrarNuevas]);

  useEffect(() => {
    montadoRef.current = true;
    const recuperarVisibilidad = () => {
      if (document.visibilityState === 'visible') actualizar();
      else {
        consultaRef.current?.abort(); consultaRef.current = null;
        setCargando(false); setActualizando(false);
      }
    };
    const inicio = window.setTimeout(actualizar, 0);
    let ultima = Date.now(), pendiente = null;
    const refrescar = () => {
      window.clearTimeout(pendiente);
      if (!montadoRef.current || document.visibilityState === 'hidden') return;
      if (consultaRef.current || accionRef.current) { pendiente = window.setTimeout(refrescar, 250); return; }
      actualizar();
    };
    const tiempoReal = (e) => {
      if (e.detail?.canal === 'notificaciones' || (abiertoRef.current && e.detail?.canal === 'postulaciones' && e.detail?.tipo === 'datos')) {
        ultima = Date.now(); refrescar();
      }
    };
    const recuperar = e => { if (e.detail?.servicio === 'usuarios') refrescar(); };
    const intervalo = window.setInterval(() => {
      if (!canalDisponible('notificaciones') || Date.now() - ultima >= 120000) { ultima = Date.now(); actualizar(); }
    }, 30000);
    window.addEventListener('recursiva:tiempo-real', tiempoReal);
    window.addEventListener('recursiva:servicio-recuperado', recuperar);
    document.addEventListener('visibilitychange', recuperarVisibilidad);
    window.addEventListener('focus', recuperarVisibilidad);
    return () => {
      montadoRef.current = false;
      window.clearTimeout(inicio);
      window.clearInterval(intervalo); window.clearTimeout(pendiente);
      consultaRef.current?.abort(); accionRef.current?.abort();
      consultaRef.current = null; accionRef.current = null;
      document.removeEventListener('visibilitychange', recuperarVisibilidad);
      window.removeEventListener('focus', recuperarVisibilidad);
      window.removeEventListener('recursiva:tiempo-real', tiempoReal);
      window.removeEventListener('recursiva:servicio-recuperado', recuperar);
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

  useEffect(() => {
    const abrir = () => {
      if (abiertoRef.current) return;
      consultaRef.current?.abort(); consultaRef.current = null;
      abiertoRef.current = true; setAbierto(true); setErrorAccion(''); actualizar();
    };
    window.addEventListener('recursiva:abrir-notificaciones', abrir);
    return () => window.removeEventListener('recursiva:abrir-notificaciones', abrir);
  }, [actualizar]);
  function alternarMenu() {
    if (abiertoRef.current) { cerrar(); return; }
    consultaRef.current?.abort(); consultaRef.current = null;
    abiertoRef.current = true; setAbierto(true); setErrorAccion('');
    setCargando(false); setActualizando(false); actualizar();
  }

  async function abrirReferencia(n) {
    if (accionRef.current) return;
    if (n.evento === 'N14') {
      await marcarLeidas(n, '/postulaciones/pendientes?configuracion=1');
      return;
    }
    let actual = n;
    try {
      if (grupos[n.evento] === 'prep' && n.referenciaId) {
        const prep = await obtenerPreparacion(n.referenciaId);
        const esperado = n.evento === 'N04' ? 'PendienteAprobacionCv' : 'PendienteAprobacion';
        if (prep.estado === 'Cancelada') { avisar('La preparación fue cancelada.', 'info'); return; }
        if (prep.estado === 'Enviada' && prep.postulacionId) {
          avisar('La preparación ya fue enviada.', 'info');
          await marcarLeidas(n, `/postulaciones/realizadas?postulacion=${encodeURIComponent(prep.postulacionId)}`); return;
        }
        if (acciones.has(n.evento) && prep.estado !== esperado) {
          avisar('La preparación cambió de estado.', 'info');
          if (['PendienteAprobacion', 'PendienteAprobacionCv'].includes(prep.estado)) {
            await marcarLeidas(n, `/postulaciones/aprobaciones?preparacion=${encodeURIComponent(prep.id)}`); return;
          }
          await marcarLeidas(n, null, prep.id); return;
        }
      }
      [actual] = await consultarVigencia([n]);
      const acceso = accesoNotificacion(actual);
      if (!acceso) { avisar(actual.vigencia === 'Sin confirmar' ? 'No se pudo verificar el elemento. Volvé a intentarlo.' : 'El elemento ya no está disponible.', actual.vigencia === 'Sin confirmar' ? 'error' : 'info'); return; }
      await marcarLeidas(n, acceso[1], acceso[2]);
    } catch (err) { avisar(err.message || 'No se pudo consultar el detalle. Volvé a intentarlo.', 'error'); }
  }
  async function marcarLeidas(notificacion = null, destino = null, seguimiento = null) {
    if (notificacion?.leido && (destino || seguimiento)) { cerrar(); if (seguimiento) verSeguimientoIA(seguimiento); else navegar(destino); return; }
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
      if (destino || seguimiento) { cerrar(); if (seguimiento) verSeguimientoIA(seguimiento); else navegar(destino); }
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
  const visibles = lista.filter(n => filtro === 'todas' || !n.leido);

  return <div className="relative" ref={menuRef}>
    <button ref={campanaRef} type="button" aria-label={`Notificaciones${noLeidas > 0 ? `, ${noLeidas} sin leer` : ''}`}
      aria-expanded={abierto} aria-controls={abierto ? panelId : undefined}
      title={error ? 'No se pudieron actualizar las notificaciones' : 'Notificaciones'} onClick={alternarMenu}
      className={`relative inline-flex items-center rounded-xl p-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-500 ${abierto ? 'bg-primary-100 text-primary-700' : 'text-slate-600 hover:bg-primary-50 hover:text-primary-700'}`}>
      <Bell size={21}/>
      {noLeidas > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">{noLeidas > 99 ? '99+' : noLeidas}</span>}
      {error && noLeidas === 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"/>}
    </button>
    {abierto && <section id={panelId} ref={panelRef} aria-label="Panel de notificaciones" style={{ visibility: 'hidden' }} className="fixed z-50 flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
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
        <div className="mt-3 flex gap-1" aria-label="Filtrar notificaciones">{[['todas','Todas'],['sinLeer','No leídas']].map(([id, texto]) => <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)} className={`rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer ${filtro === id ? 'bg-primary-100 text-primary-800' : 'text-slate-600 hover:bg-slate-100'}`}>{texto}</button>)}</div>
      </header>
      {(error || errorAccion) && <div role="alert" className="m-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
        <div className="flex items-start gap-2"><AlertCircle size={16} className="shrink-0"/><span>{errorAccion || error}</span></div>
        {error && <button type="button" disabled={actualizando || ocupado} onClick={actualizar} className="mt-2 font-semibold underline cursor-pointer disabled:opacity-50">Reintentar consulta</button>}
      </div>}
      <div aria-busy={cargando} className="min-h-0 max-h-[min(420px,60vh)] flex-1 overflow-y-auto divide-y divide-slate-100">
        {cargando ? <SkeletonNotificaciones/> : !consultado ? (!error && <p role="status" className="p-5 text-center text-sm text-slate-500">Consultando notificaciones...</p>) : visibles.length === 0 && !error ?
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center"><div className="rounded-2xl bg-slate-100 p-4"><BellOff size={26} className="text-slate-400"/></div><p className="text-sm font-semibold text-slate-800">{filtro === 'todas' ? 'No tenés notificaciones' : 'No hay notificaciones para este filtro'}</p><p className="text-xs text-slate-500">Las novedades de tu actividad aparecerán acá.</p></div> : visibles.map(n => {
            const categoria = Object.hasOwn(tipos, n.tipo) ? tipos[n.tipo] : tipos.Sistema;
            const tipo = { ...categoria, nombre: categoriasEvento[n.evento] || categoria.nombre,
              color: tonosEvento[n.evento] || categoria.color };
            const Icono = iconosEvento[n.evento] || tipo.icono;
            const acceso = accesoNotificacion(n);
            return <article key={n.id} className={`flex items-start gap-3 border-l-[3px] p-3.5 transition-colors ${n.leido ? 'border-transparent bg-white' : 'border-primary-500 bg-primary-50/60'}`}>
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${n.vigencia && n.vigencia !== 'Vigente' ? 'bg-slate-100 text-slate-500' : tipo.color}`}><Icono size={18}/></div>
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-xs font-semibold text-slate-700">{tipo.nombre}</span>{!n.leido && <span className="rounded-full bg-primary-100 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700">Nueva</span>}</div>
                <p className={`mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed ${n.leido ? 'text-slate-500' : 'font-medium text-slate-800'}`}>{n.mensaje}</p>
                {formatearFecha(n.fecha) && <time dateTime={n.fecha} className="mt-2 block text-[11px] text-slate-500">{formatearFecha(n.fecha)}</time>}
                {n.vigencia && n.vigencia !== 'Vigente' && <p className="mt-1 text-xs font-medium text-slate-500">{n.vigencia}</p>}
                {(acceso || grupos[n.evento]) && <button type="button" disabled={ocupado} onClick={() => abrirReferencia(n)} className="accion-informativa mt-2 inline-flex items-center gap-1 rounded-lg bg-primary-50 px-2 py-1 text-xs font-semibold text-primary-700 hover:bg-primary-100 disabled:opacity-50 cursor-pointer">{acceso?.[0] || "Consultar detalle"} <ArrowRight size={13}/></button>}
              </div>
              {!n.leido && <button type="button" title="Marcar como leída" aria-label={`Marcar como leída: ${n.mensaje}`} disabled={ocupado} onClick={() => marcarLeidas(n)} className="shrink-0 rounded-lg p-2 text-primary-700 hover:bg-primary-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">{procesando === n.id ? <LoaderCircle size={16} className="animate-spin"/> : <Check size={16}/>}</button>}
            </article>;
          })}
      </div>
      <footer className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-center text-[11px] text-slate-500">{actualizando ? 'Actualizando notificaciones...' : error ? 'No se pudo confirmar la información actualizada.' : 'Las notificaciones se actualizan automáticamente.'}</footer>
    </section>}
  </div>;
}
