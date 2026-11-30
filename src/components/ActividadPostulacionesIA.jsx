import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { Sparkles, LoaderCircle, ChevronDown, ChevronUp, MessageCircle, ArrowRight } from 'lucide-react';
import { preparacionActiva, obtenerPreparacion, notificarCambioOfertas, adelantarEvaluacion, avisar } from '../services/postulacionesService';
import CancelarPreparacion from './CancelarPreparacion';
import { canalDisponible } from '../services/signalrService';

const DetalleOferta = lazy(() => import('./DetalleOferta'));

const estadosEnCurso = {
  Preparando: 'La IA está preparando una postulación',
  EnModificacion: 'La IA está ajustando una postulación',
  AplicandoCv: 'La IA está aplicando cambios al CV',
  Enviando: 'La IA está enviando una postulación',
  CancelacionSolicitada: 'Se está deteniendo una preparación con IA',
};

const estados = {
  ...estadosEnCurso,
  PendienteAprobacion: 'La propuesta requiere tu aprobación',
  PendienteAprobacionCv: 'Los cambios del CV requieren aprobación',
  Enviada: 'Postulación enviada',
  Fallida: 'No se pudo completar la preparación',
  Cancelada: 'Preparación cancelada',
};
const etiquetasEvaluacion = { Evaluando: 'Buscando ofertas', Candidatos: 'Evaluando ofertas', SinCandidatos: 'Sin ofertas elegibles', CupoAgotado: 'Límite diario alcanzado', Desactivado: 'Agente desactivado', PerfilIncompleto: 'Perfil laboral incompleto', ConfiguracionInvalida: 'Configuración inválida', Error: 'Error de evaluación', ErrorPreparacion: 'Error de preparación', Ocupado: 'Agente ocupado' };
const requiereAprobacion = (p) => ['PendienteAprobacion', 'PendienteAprobacionCv'].includes(p?.estado);
const firma = (p) => p ? `${p.id}:${p.estado}:${p.versionEdicion}` : '';

export default function ActividadPostulacionesIA() {
  const { pathname } = useLocation();
  const [consulta, setConsulta] = useState(null);
  const [error, setError] = useState(false);
  const [expandida, setExpandida] = useState(false);
  const panelRef = useRef(null);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const medir = () => document.documentElement.style.setProperty('--alto-agente-ia', `${Math.ceil(panel.getBoundingClientRect().height)}px`);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(panel);
    return () => { observador.disconnect(); document.documentElement.style.removeProperty('--alto-agente-ia'); };
  }, []);
  const [adelantando, setAdelantando] = useState(false);
  const [detalleOferta, setDetalleOferta] = useState(null);
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!expandida) return;
    const actualizarHora = () => setAhora(Date.now());
    const reloj = window.setInterval(actualizarHora, 1000);
    window.addEventListener('focus', actualizarHora);
    document.addEventListener('visibilitychange', actualizarHora);
    return () => { window.clearInterval(reloj); window.removeEventListener('focus', actualizarHora); document.removeEventListener('visibilitychange', actualizarHora); };
  }, [expandida]);

  const [objetivo, setObjetivo] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [errorDetalle, setErrorDetalle] = useState('');
  const firmaAnterior = useRef(null);
  const trabajoAnterior = useRef(null);
  const ultimaSincronizacion = useRef(0);

  useEffect(() => {
    let vigente = true;
    let consultando = false;
    let inmediato = false;
    let intervalo = null;
    let controlador = null;
    let espera = 5000;
    const consultar = async () => {
      window.clearTimeout(intervalo);
      if (!vigente || document.visibilityState === 'hidden') return;
      if (consultando) { inmediato = true; return; }
      consultando = true;
      controlador = new AbortController();
      try {
        const respuesta = await preparacionActiva(controlador.signal);
        if (!vigente) return;
        setConsulta(respuesta); setAhora(Date.now()); setError(false);
        const idActivo = respuesta?.preparacion?.id || null;
        espera = idActivo ? 2000 : (respuesta?.intervaloSegundos <= 30 ? 5000 : 10000);
        if (idActivo && idActivo !== trabajoAnterior.current) {
          // Una nueva preparación sustituye automáticamente el seguimiento anterior.
          setObjetivo(null); setDetalle(null); setErrorDetalle('');
        }
        trabajoAnterior.current = idActivo;
        const nuevaFirma = `${firma(respuesta?.preparacion)}|${firma(respuesta?.ultimaPreparacion)}|${firma(respuesta?.ultimoResultado)}`;
        const cambio = firmaAnterior.current !== null && firmaAnterior.current !== nuevaFirma;
        const ahora = Date.now();
        if ((!canalDisponible('postulaciones') && cambio) || (firmaAnterior.current !== null && ahora - ultimaSincronizacion.current >= 120000)) {
          ultimaSincronizacion.current = ahora;
          notificarCambioOfertas('sincronizar-ia');
        }
        if (firmaAnterior.current === null) ultimaSincronizacion.current = ahora;
        firmaAnterior.current = nuevaFirma;
      } catch { if (vigente && !controlador.signal.aborted) { setError(true); espera = 10000; } }
      finally {
        consultando = false;
        if (vigente && document.visibilityState !== 'hidden') {
          intervalo = window.setTimeout(consultar, inmediato ? 0 : canalDisponible('postulaciones') ? 60000 : espera);
        }
        inmediato = false;
      }
    };
    const actualizar = (e) => { if (e.detail?.accion !== 'sincronizar-ia') consultar(); };
    const tiempoReal = (e) => { if (e.detail?.canal === 'postulaciones' && e.detail?.tipo !== 'datos') consultar(); };
    const seguir = (evento) => {
      setObjetivo(evento.detail?.preparacionId || null);
      setDetalle(null); setErrorDetalle(''); setAhora(Date.now()); setExpandida(true);
      consultar();
    };
    consultar();
    window.addEventListener('focus', consultar);
    window.addEventListener('recursiva:ofertas-actualizadas', actualizar);
    window.addEventListener('recursiva:tiempo-real', tiempoReal);
    window.addEventListener('recursiva:ver-seguimiento-ia', seguir);
    document.addEventListener('visibilitychange', consultar);
    return () => {
      vigente = false;
      window.clearTimeout(intervalo);
      controlador?.abort();
      window.removeEventListener('focus', consultar);
      window.removeEventListener('recursiva:ofertas-actualizadas', actualizar);
      window.removeEventListener('recursiva:tiempo-real', tiempoReal);
      window.removeEventListener('recursiva:ver-seguimiento-ia', seguir);
      document.removeEventListener('visibilitychange', consultar);
    };
  }, []);

  useEffect(() => {
    if (!expandida || !objetivo) return;
    let vigente = true;
    let consultando = false;
    const consultar = async () => {
      if (!vigente || consultando) return;
      consultando = true;
      try {
        const p = await obtenerPreparacion(objetivo);
        if (vigente) { setDetalle(p); setErrorDetalle(''); }
      } catch (e) { if (vigente) setErrorDetalle(e.message); }
      finally { consultando = false; }
    };
    consultar();
    let ultima = Date.now();
    const actualizar = () => { if (document.visibilityState !== 'hidden') { ultima = Date.now(); consultar(); } };
    const reloj = window.setInterval(() => { if (!canalDisponible('postulaciones') || Date.now() - ultima >= 60000) actualizar(); }, 5000);
    window.addEventListener('recursiva:ofertas-actualizadas', actualizar);
    window.addEventListener('focus', actualizar);
    return () => { vigente = false; window.clearInterval(reloj); window.removeEventListener('recursiva:ofertas-actualizadas', actualizar); window.removeEventListener('focus', actualizar); };
  }, [expandida, objetivo]);

  const activa = consulta?.preparacion;
  const ultima = consulta?.ultimaPreparacion;
  const enCurso = !!estadosEnCurso[activa?.estado];
  const sinOfertaActual = ['SinCandidatos', 'CupoAgotado', 'Desactivado', 'PerfilIncompleto', 'ConfiguracionInvalida', 'Error', 'ErrorPreparacion', 'Evaluando', 'Candidatos', 'Ocupado'].includes(consulta?.evaluacion?.estado);
  const resultadoActual = objetivo ? (ultima?.id === objetivo ? ultima : detalle?.id === objetivo ? detalle : null) : ultima;
  const seguimiento = objetivo ? resultadoActual : activa || (sinOfertaActual || ['Cancelada', 'Fallida'].includes(resultadoActual?.estado) ? null : resultadoActual);
  const nombre = seguimiento?.id === activa?.id ? consulta?.oferta?.titulo : seguimiento?.id === ultima?.id ? ultima?.titulo : seguimiento?.titulo || (seguimiento?.empleoId ? 'Ver oferta relacionada' : null);
  const estadoVisible = error ? 'Reconectando con el servicio' : !consulta ? 'Consultando actividad…' : enCurso ? estadosEnCurso[activa.estado] : seguimiento ? estados[seguimiento.estado] || 'Agente disponible' : sinOfertaActual ? (etiquetasEvaluacion[consulta.evaluacion?.estado] || 'Agente en espera') : ultima?.estado === 'Cancelada' ? 'Preparación cancelada' : ultima?.estado === 'Fallida' ? 'Preparación fallida' : 'Agente disponible';
  const motivo = error ? 'No se pudo consultar el estado. Se reintentará automáticamente.'
    : !consulta ? 'Consultando el servicio.'
    : consulta.integracionHabilitada === false ? 'La integración con Chatbot está deshabilitada.'
    : consulta.procesamientoHabilitado === false ? 'El ciclo autónomo está deshabilitado.'
    : consulta.modo === 'Desactivada' ? 'El agente está desactivado para tu cuenta.'
    : consulta.evaluacion?.mensaje || 'Aún no se registró una evaluación autónoma para esta cuenta.';
  const cupo = consulta?.cupoDiario;
  const cupoCompleto = !error && !!cupo && cupo.consumidas >= cupo.limite;
  const modoDesactivado = !error && consulta?.modo === 'Desactivada' && !enCurso;
  const proximo = consulta?.proximoCicloUtc ? Date.parse(consulta.proximoCicloUtc) : NaN;
  const segundosRestantes = Number.isFinite(proximo) ? Math.max(0, Math.ceil((proximo - ahora) / 1000)) : null;
  const habilitado = !error && consulta?.integracionHabilitada && consulta?.procesamientoHabilitado && ['Automatica', 'Asistida'].includes(consulta?.modo);
  const cancelacionVisible = !error && (activa?.estado === 'CancelacionSolicitada' ||
    (!activa && !sinOfertaActual && resultadoActual?.estado === 'Cancelada'));
  const modoVisible = error || !consulta ? 'Sin confirmar' : consulta.modo === 'Automatica' ? 'Automática'
    : consulta.modo === 'Asistida' ? 'Asistida' : consulta.modo === 'Desactivada' ? 'Desactivada' : 'Sin configurar';
  const colorModo = error || !consulta ? 'text-white/85' : consulta.modo === 'Automatica' ? 'text-emerald-100'
    : consulta.modo === 'Asistida' ? 'text-amber-100' : 'text-slate-100';
  const tono = error
    ? { cabecera: 'from-slate-700 via-slate-600 to-amber-800', panel: 'border-amber-200 bg-amber-50 text-amber-900', punto: 'bg-amber-200', anillo: 'ring-amber-200/80' }
    : ['Error', 'ErrorPreparacion'].includes(consulta?.evaluacion?.estado)
    ? { cabecera: 'from-rose-800 via-red-700 to-orange-700', panel: 'border-rose-200 bg-rose-50 text-rose-900', punto: 'bg-rose-300', anillo: 'ring-rose-200/80' }
    : modoDesactivado ? { cabecera: 'from-slate-700 via-slate-600 to-zinc-700', panel: 'border-slate-200 bg-slate-100 text-slate-800', punto: 'bg-slate-300', anillo: 'ring-slate-200/80' }
    : cupoCompleto && !enCurso ? { cabecera: 'from-yellow-800 via-amber-800 to-yellow-700', panel: 'border-yellow-200 bg-yellow-50 text-yellow-900', punto: 'bg-yellow-200', anillo: 'ring-yellow-200/80' }
    : cancelacionVisible ? { cabecera: 'from-slate-800 via-orange-800 to-amber-800', panel: 'border-orange-200 bg-orange-50 text-orange-900', punto: 'bg-orange-300', anillo: 'ring-orange-200/80' }
    : enCurso ? { cabecera: 'from-sky-700 via-indigo-700 to-fuchsia-700', panel: 'border-violet-200 bg-violet-50 text-violet-900', punto: 'bg-cyan-300', anillo: 'ring-indigo-200/80' }
    : requiereAprobacion(seguimiento) ? { cabecera: 'from-violet-700 via-purple-700 to-indigo-700', panel: 'border-violet-200 bg-violet-50 text-violet-900', punto: 'bg-violet-200', anillo: 'ring-violet-200/80' }
    : seguimiento?.estado === 'Enviada' ? { cabecera: 'from-emerald-800 via-teal-700 to-cyan-700', panel: 'border-emerald-200 bg-emerald-50 text-emerald-900', punto: 'bg-emerald-200', anillo: 'ring-emerald-200/80' }
    : !consulta ? { cabecera: 'from-sky-700 via-indigo-700 to-teal-700', panel: 'border-sky-200 bg-sky-50 text-sky-900', punto: 'bg-sky-200', anillo: 'ring-sky-200/80' }
    : !habilitado ? { cabecera: 'from-slate-700 via-slate-600 to-zinc-700', panel: 'border-slate-200 bg-slate-100 text-slate-800', punto: 'bg-slate-300', anillo: 'ring-slate-200/80' }
    : { cabecera: 'from-blue-800 via-sky-700 to-teal-700', panel: 'border-sky-200 bg-sky-50 text-sky-900', punto: 'bg-emerald-200', anillo: 'ring-sky-200/80' };
  const enlace = (p) => requiereAprobacion(p) ? `/postulaciones/aprobaciones?preparacion=${encodeURIComponent(p.id)}`
    : p?.estado === 'Enviada' && p.postulacionId ? `/postulaciones/realizadas?postulacion=${encodeURIComponent(p.postulacionId)}` : null;
  // No enlazar un resultado de una ejecucion anterior mientras hay otra en curso.
  const destino = !error && !activa && !enCurso ? enlace(seguimiento) : null;
  const estadoBreve = error ? 'Reconectando…' : !consulta ? 'Consultando…' : enCurso ? 'Trabajando…'
    : sinOfertaActual ? (etiquetasEvaluacion[consulta.evaluacion?.estado] || 'Agente en espera') : requiereAprobacion(seguimiento) ? 'Requiere aprobación' : seguimiento?.estado === 'Enviada' ? 'Postulación enviada'
    : ultima?.estado === 'Cancelada' ? 'Preparación cancelada' : ultima?.estado === 'Fallida' ? 'Preparación fallida' : consulta.modo === 'Desactivada' ? 'Agente desactivado' : ['Error', 'ErrorPreparacion'].includes(consulta.evaluacion?.estado) ? 'Revisar actividad' : consulta.evaluacion?.estado === 'SinCandidatos' ? 'Sin ofertas elegibles' : 'Disponible';
  const puedeAdelantar = habilitado && !activa && !cupoCompleto && !!cupo && consulta?.adelantoDisponible === true && segundosRestantes > 0;
  async function adelantar() {
    if (!puedeAdelantar || adelantando) return;
    setAdelantando(true);
    try {
      await adelantarEvaluacion();
      setConsulta((anterior) => anterior ? { ...anterior, adelantoDisponible: false, proximoCicloUtc: null } : anterior);

      notificarCambioOfertas('adelantar-evaluacion');
    } catch (err) { avisar(err.message, 'error'); notificarCambioOfertas('conflicto'); }
    finally { setAdelantando(false); }
  }
  const abrirChat = (contextual = true) => {
    const contextos = [
      ['/empleos', 'Ayudame a buscar ofertas de empleo adecuadas para mi perfil.'],
      ['/recomendaciones', 'Ayudame a interpretar mis recomendaciones laborales.'],
      ['/postulaciones/pendientes', 'Ayudame a organizar mis ofertas pendientes de postulación.'],
      ['/postulaciones/aprobaciones', 'Ayudame a revisar mis preparaciones pendientes de aprobación.'],
      ['/postulaciones/realizadas', 'Ayudame a consultar mis postulaciones realizadas.'],
      ['/cvs', 'Ayudame a revisar y mejorar mis CV.'],
      ['/perfil/laboral', 'Ayudame a revisar mi perfil laboral.'],
    ];
    const mensaje = contextual ? contextos.find(([ruta]) => pathname === ruta)?.[1] || '' : '';
    window.dispatchEvent(new CustomEvent('abrir-chatbot', { detail: { mensaje } }));
  };

  return createPortal(<><aside ref={panelRef} aria-label="Agente IA y actividad de postulaciones" className="fixed bottom-3 left-3 z-40 max-w-[calc(100vw-1.5rem)] sm:bottom-4 sm:left-4">
    <div className={`w-[300px] max-w-full max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl ring-2 ${tono.anillo}`}>
      <div className={`flex flex-wrap items-center gap-1.5 bg-gradient-to-br ${tono.cabecera} px-2.5 py-2.5 text-white`}>
        <button type="button" onClick={() => abrirChat()} className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer" title="Abrir Chatbot según la sección">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-300/90 via-white/35 to-fuchsia-300/80 shadow-sm ring-1 ring-white/60 ${enCurso ? 'animate-pulse' : ''}`}><Sparkles size={19}/></span>
          <span className="min-w-0"><span className="block text-xs font-bold">Agente IA</span><span role="status" aria-live="polite" className="flex items-center gap-1 truncate text-[10px] font-medium text-white"><span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${tono.punto}`}/>{enCurso && !error && <LoaderCircle size={11} className="shrink-0 animate-spin"/>}{modoDesactivado ? 'Agente desactivado' : cupoCompleto && !enCurso ? 'Cupo diario alcanzado' : cancelacionVisible ? (activa ? 'Cancelando…' : 'Preparación cancelada') : estadoBreve}</span></span>
        </button>
        <button type="button" onClick={() => abrirChat(false)} aria-label="Abrir chat a la derecha" title="Abrir chat" className="rounded p-1 hover:bg-white/20 cursor-pointer"><MessageCircle size={15}/></button>
        <button type="button" onClick={() => { setAhora(Date.now()); setExpandida((v) => !v); setObjetivo(null); }} aria-expanded={expandida} aria-label={expandida ? 'Contraer seguimiento' : 'Ampliar seguimiento'} className="rounded p-1 hover:bg-white/20 cursor-pointer">{expandida ? <ChevronDown size={17}/> : <ChevronUp size={17}/>}</button>
        <div className="flex basis-full items-center justify-between gap-2 border-t border-white/20 pt-1.5 text-[10px] leading-tight">
          <span className={`min-w-0 font-medium ${colorModo}`}>Modo: {modoVisible}</span>
          <Link to="/postulaciones/pendientes?configuracion=1" onClick={() => setExpandida(false)} className="shrink-0 rounded px-0.5 py-0.5 font-semibold text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" title="Abrir configuración del agente">Configuración</Link>
        </div>
      </div>
      {!expandida && <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] text-slate-600"><span>Cupo diario</span><strong className={`tabular-nums ${modoDesactivado ? 'text-slate-600' : cupoCompleto ? 'text-yellow-800' : 'text-primary-700'}`}>{!error && cupo ? `${cupo.consumidas}/${cupo.limite}` : '—'}</strong>{destino && <Link to={destino} aria-label="Ver postulación" title="Ver postulación" className="flex items-center gap-1 font-semibold text-primary-700 hover:underline">Ver postulación <ArrowRight size={12}/></Link>}</div>}
      {expandida && <div className="space-y-2 px-3 py-3 text-xs">
        <div role="status" aria-live="polite" className={`rounded-xl border p-3 ${tono.panel}`}>
          <p className="text-xs font-bold">{modoDesactivado ? 'Agente desactivado' : cancelacionVisible ? (activa ? 'Cancelando preparación' : 'Preparación cancelada') : error ? estadoVisible : seguimiento ? estados[seguimiento.estado] || estadoVisible : estadoVisible}</p>
          {!error && seguimiento && nombre && <button type="button" onClick={() => setDetalleOferta({ empleoId: seguimiento.empleoId, titulo: nombre })} className="accion-informativa mt-2 flex w-full items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-left font-semibold text-sky-800 hover:bg-sky-100 hover:underline cursor-pointer"><span className="break-words">{nombre}</span><ArrowRight size={14} className="shrink-0"/></button>}
          {!error && seguimiento && <dl className="mt-2 grid gap-1 border-t border-slate-200/80 pt-2 text-[11px] text-slate-700">
            <div><dt className="inline font-medium">Origen: </dt><dd className="inline">{seguimiento.origen === 'IniciativaIA' ? 'Agente autónomo' : 'Solicitud del usuario'}</dd></div>
            {seguimiento.fuenteOferta && <div><dt className="inline font-medium">Lista: </dt><dd className="inline">{seguimiento.fuenteOferta}</dd></div>}
            {seguimiento.fechaActualizacion && <div><dt className="inline font-medium">Actualizado: </dt><dd className="inline">{new Date(seguimiento.fechaActualizacion).toLocaleString('es-AR')}</dd></div>}
          </dl>}
          {!enCurso && !error && consulta?.evaluacion?.estado !== 'EvaluacionFinalizada' && <p className="mt-1 text-slate-600">{motivo}</p>}
          {error && <p className="mt-1 text-slate-600">No se pudo consultar el estado. Reintentando…</p>}
          {objetivo && !seguimiento && !sinOfertaActual && !['Cancelada', 'Fallida'].includes(resultadoActual?.estado) && !errorDetalle && <p className="mt-1 text-slate-600">Consultando preparación…</p>}
          {errorDetalle && <p role="alert" className="mt-1 text-red-700">{errorDetalle}</p>}
        </div>
        {habilitado && !enCurso && segundosRestantes !== null && !cupoCompleto && consulta?.evaluacion?.estado !== 'CupoAgotado' && <div className="flex items-center justify-between rounded-xl border border-cyan-200 bg-cyan-50 px-2.5 py-2 text-cyan-900"><span>Próxima evaluación</span><strong className="tabular-nums">{segundosRestantes > 0 ? `${Math.floor(segundosRestantes / 60)}:${String(segundosRestantes % 60).padStart(2, '0')}` : 'Evaluando…'}</strong></div>}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <button type="button" disabled={!puedeAdelantar || adelantando} onClick={adelantar} title={cupoCompleto ? 'Cupo diario alcanzado' : 'Adelantar únicamente tu próxima evaluación'} className="accion-ia-secundaria rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer">{adelantando ? 'Solicitando…' : 'Adelantar'}</button>
        </div>
        {cupoCompleto && <p role="status" className={`rounded-lg border px-2 py-2 font-semibold ${modoDesactivado ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-yellow-200 bg-yellow-50 text-yellow-900'}`}>{modoDesactivado ? 'Cupo diario alcanzado. El agente está desactivado.' : 'Alcanzaste el límite diario. El agente esperará a que haya cupo disponible.'}</p>}
        <div className="flex items-center justify-between"><span className="text-slate-600">Cupo diario del agente</span><strong className={`tabular-nums ${modoDesactivado ? 'text-slate-600' : cupoCompleto ? 'text-yellow-800' : 'text-primary-700'}`}>{!error && cupo ? `${cupo.consumidas}/${cupo.limite}` : '—'}</strong></div>
        {!error && cupo && <div role="progressbar" aria-label="Cupo diario consumido" aria-valuemin={0} aria-valuemax={cupo.limite} aria-valuenow={Math.min(cupo.consumidas, cupo.limite)} className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full bg-gradient-to-r transition-[width] duration-300 ${modoDesactivado ? 'from-slate-400 via-slate-500 to-slate-600' : cupoCompleto ? 'from-yellow-400 via-yellow-500 to-amber-500' : 'from-sky-500 via-teal-500 to-emerald-500'}`} style={{ width: `${Math.min(100, cupo.consumidas / Math.max(1, cupo.limite) * 100)}%` }}/></div>}
        {!error && ['Preparando', 'EnModificacion'].includes(activa?.estado) && <CancelarPreparacion key={activa.id} preparacion={activa} className="w-full rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"/>}
        {destino && <Link to={destino} onClick={() => { setExpandida(false); setObjetivo(null); }} className={`flex items-center justify-between rounded-lg px-3 py-2 font-semibold text-white ${requiereAprobacion(seguimiento) ? 'accion-principal' : 'accion-navegacion'}`}>{requiereAprobacion(seguimiento) ? 'Revisar aprobación' : 'Ver postulación'} <ArrowRight size={14}/></Link>}
      </div>}
    </div>
  </aside>{detalleOferta && <Suspense fallback={<div role="status" className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/50"><div className="rounded-xl bg-white p-4 text-sm text-slate-700">Cargando detalle… <button type="button" onClick={() => setDetalleOferta(null)} className="ml-3 text-primary-700 underline">Cerrar</button></div></div>}><DetalleOferta key={detalleOferta.empleoId} empleo={detalleOferta} onCerrar={() => setDetalleOferta(null)} mostrarAcciones={false}/></Suspense>}</>, document.body);
}
