import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, BookmarkPlus, LoaderCircle, Sparkles, FilePenLine } from 'lucide-react';
import { agregarPendiente, avisar, estadoOfertas, solicitarPostulacionIA, descartarOferta, restaurarOferta, validarDisponibilidadManual, verSeguimientoIA, notificarCambioOfertas } from '../services/postulacionesService';
import { obtenerUsuarioIdActual } from '../services/usuariosService';
import ModalPostulacionManual from './ModalPostulacionManual';
import ConfirmacionAccion from './ConfirmacionAccion';

export default function AccionesPostulacion({ empleo, onSolicitarLogin, mostrarDescarteSiempre = false }) {
  const empleoId = empleo?.empleoId || empleo?.id;
  const [abierto, setAbierto] = useState(false);
  const [manual, setManual] = useState(false);
  const [confirmandoIA, setConfirmandoIA] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [preparandoIA, setPreparandoIA] = useState(false);
  const navegar = useNavigate();
  const [postulacionId, setPostulacionId] = useState(null);
  const postulado = !!postulacionId;
  function revisarTrabajo(p) {
    if (['PendienteAprobacion', 'PendienteAprobacionCv'].includes(p.estado))
      navegar(`/postulaciones/aprobaciones?preparacion=${encodeURIComponent(p.id)}`);
    else verSeguimientoIA(p.id);
  }
  const [trabajo, setTrabajo] = useState(null);
  const [verificandoManual, setVerificandoManual] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [verificado, setVerificado] = useState(false);
  const [descartada, setDescartada] = useState(false);
  const [descartesVerificados, setDescartesVerificados] = useState(false);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const [actualizandoDescarte, setActualizandoDescarte] = useState(false);
  const ref = useRef(null);
  const usuarioId = obtenerUsuarioIdActual();

  useEffect(() => {
    let activo = true;
    let consulta = 0;
    const actualizarEstado = () => {
      const numero = ++consulta;
      if (!usuarioId || !empleoId) {
        Promise.resolve().then(() => {
          if (!activo || numero !== consulta) return;
          setPostulacionId(null); setGuardado(false); setVerificado(false); setTrabajo(null);
          setDescartada(false); setDescartesVerificados(false);
        });
        return;
      }
      estadoOfertas().then(({ realizadas, guardadas, completo, descartadas, descartesVerificados: verificados, trabajos, trabajosVerificados, realizadasVerificadas, guardadasVerificadas }) => {
        if (!activo || numero !== consulta) return;
        if (realizadasVerificadas) setPostulacionId(realizadas.find((p) => p.empleoId === empleoId)?.id || null);
        if (guardadasVerificadas) setGuardado(guardadas.some((p) => p.empleoId === empleoId));
        if (trabajosVerificados) setTrabajo(trabajos.find((p) => p.empleoId === empleoId) || null);
        setVerificado(completo);
        if (verificados) setDescartada(descartadas.includes(empleoId));
        setDescartesVerificados(verificados);
      }).catch(() => { if (activo && numero === consulta) { setVerificado(false); setDescartesVerificados(false); } });
    };
    actualizarEstado();
    window.addEventListener('recursiva:ofertas-actualizadas', actualizarEstado);
    return () => { activo = false; window.removeEventListener('recursiva:ofertas-actualizadas', actualizarEstado); };
  }, [empleoId, usuarioId]);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (evento) => { if (!ref.current?.contains(evento.target)) setAbierto(false); };
    const escapar = (evento) => { if (evento.key === 'Escape') setAbierto(false); };
    document.addEventListener('pointerdown', cerrar);
    document.addEventListener('keydown', escapar);
    return () => { document.removeEventListener('pointerdown', cerrar); document.removeEventListener('keydown', escapar); };
  }, [abierto]);

  function necesitaSesion() {
    if (obtenerUsuarioIdActual()) return false;
    onSolicitarLogin?.('Iniciá sesión para gestionar esta postulación.');
    return true;
  }

  async function guardar() {
    if (necesitaSesion() || guardando || guardado || postulado || actualizandoDescarte) return;
    setGuardando(true);
    try {
      await agregarPendiente(empleoId);
      setGuardado(true);
      setDescartada(false);
      avisar('Oferta agregada a tus postulaciones pendientes.');
    } catch (error) { avisar(error.message, 'error'); }
    finally { setGuardando(false); }
  }

  async function abrirManual() {
    setAbierto(false);
    if (necesitaSesion() || verificandoManual) return;
    setVerificandoManual(true);
    try {
      await validarDisponibilidadManual(empleoId);
      setManual(true);
    } catch (error) {
      avisar(error.message, 'error');
      notificarCambioOfertas('conflicto');
    } finally { setVerificandoManual(false); }
  }

  function ia() {
    setAbierto(false);
    if (necesitaSesion() || preparandoIA || actualizandoDescarte) return;
    if (trabajo) { revisarTrabajo(trabajo); return; }
    setConfirmandoIA(true);
  }

  async function ejecutarIA() {
    setConfirmandoIA(false);
    setPreparandoIA(true);
    try {
      const resultado = await solicitarPostulacionIA(empleoId);
      switch (resultado?.estado) {
        case 'Enviada':
          setPostulacionId(resultado.postulacionId || null); setGuardado(false); setTrabajo(null);
          avisar('Tu postulación se envió correctamente.'); break;
        case 'PendienteAprobacionCv':
          setTrabajo(resultado); break;
        case 'PendienteAprobacion':
          setTrabajo(resultado); break;
        case 'Fallida': avisar('No se pudo completar la preparación.', 'error'); break;
        case 'Cancelada': avisar('La preparación fue cancelada.', 'neutro'); break;
        default:
          if (resultado?.id) { setTrabajo(resultado); }
          else avisar('No se pudo confirmar el estado de la preparación.', 'error');
      }
    } catch (error) { avisar(error.message, 'error'); }
    finally { setPreparandoIA(false); }
  }

  async function cambiarDescarte() {
    if (necesitaSesion() || actualizandoDescarte || guardando || preparandoIA || !descartesVerificados) return;
    setActualizandoDescarte(true);
    try {
      if (descartada) {
        await restaurarOferta(empleoId);
        setDescartada(false);
        avisar('La oferta vuelve a interesarte.', 'info');
      } else {
        await descartarOferta(empleoId);
        setDescartada(true); setGuardado(false);
        avisar('Oferta marcada como «No me interesa».', 'info');
      }
      setConfirmandoDescarte(false);
    } catch (error) { avisar(error.message, 'error'); }
    finally { setActualizandoDescarte(false); }
  }

  if (!empleoId) return null;
  return <div className="acciones-postulacion mt-2 flex flex-col gap-1.5">
    {postulado ? <div className="flex flex-col gap-1.5"><p className="estado-postulacion flex w-full items-center justify-center rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">Ya te postulaste</p><button type="button" onClick={() => navegar(`/postulaciones/realizadas?postulacion=${encodeURIComponent(postulacionId)}`)} className="accion-navegacion w-full rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-700 cursor-pointer">Ver postulación</button></div> : trabajo ? <button type="button" onClick={() => revisarTrabajo(trabajo)} className="accion-ia-secundaria flex w-full items-center justify-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-100 cursor-pointer">{['PendienteAprobacion', 'PendienteAprobacionCv'].includes(trabajo.estado) ? 'Revisar preparación' : <><LoaderCircle size={15} className="animate-spin"/>IA preparando postulación</>}</button> : <div className="relative" ref={ref}>
      <button type="button" disabled={guardando || preparandoIA || actualizandoDescarte || verificandoManual || (!!usuarioId && !verificado)} aria-expanded={abierto} aria-haspopup="menu" onClick={() => setAbierto((x) => !x)} className="accion-principal flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60 cursor-pointer">{preparandoIA ? <><LoaderCircle size={17} className="animate-spin"/>Preparando con IA...</> : <>Postular ahora <ChevronDown size={17}/></>}</button>
      {abierto && <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-full min-w-52 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
        <button role="menuitem" onClick={abrirManual} className="accion-principal flex w-full items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-left text-sm font-semibold text-primary-700 hover:bg-primary-100 transition-colors cursor-pointer"><FilePenLine size={16} />Postular manualmente</button>
        <button role="menuitem" onClick={ia} className="accion-ia-principal borde-ia flex w-full items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-left text-sm font-semibold text-violet-700 hover:bg-violet-100 transition-colors cursor-pointer"><Sparkles size={16} />Postular con IA</button>
      </div>}
    </div>}
    {!postulado && <button type="button" disabled={guardando || guardado || preparandoIA || actualizandoDescarte || !!trabajo || (!!usuarioId && !verificado)} onClick={guardar} className="accion-secundaria flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer">{guardando ? <LoaderCircle size={16} className="animate-spin"/> : <BookmarkPlus size={16}/>} {guardado ? 'Pendiente de postulación' : 'Postularme después'}</button>}
    {usuarioId && (!postulado || mostrarDescarteSiempre) && descartesVerificados && <div className="flex flex-wrap items-center justify-between gap-2">
      {descartada && !mostrarDescarteSiempre && <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">Oculta de recomendaciones</span>}
      <button type="button" disabled={actualizandoDescarte || guardando || preparandoIA || !!trabajo} onClick={() => descartada ? cambiarDescarte() : setConfirmandoDescarte(true)} className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${descartada ? 'accion-positiva border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100' : 'accion-peligro border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'}`}>{actualizandoDescarte && <LoaderCircle size={14} className="animate-spin"/>}{descartada ? 'Me interesa' : 'No me interesa'}</button>
    </div>}
    {usuarioId && (!postulado || mostrarDescarteSiempre) && verificado && !descartesVerificados && <p className="text-xs text-slate-500">No se pudo consultar si la oferta está excluida del agente.</p>}
    <ConfirmacionAccion abierto={confirmandoDescarte} titulo="No me interesa esta oferta" mensaje="La oferta dejará de aparecer en Recomendaciones y se quitará de pendientes si estaba guardada. El agente no la seleccionará hasta que elijas «Me interesa»." confirmar="No me interesa" peligro ocupado={actualizandoDescarte} onConfirmar={cambiarDescarte} onCancelar={() => setConfirmandoDescarte(false)}/>
    {preparandoIA && <p role="status" className="text-sm text-primary-700">Solicitando preparación de postulación con IA...</p>}
    {!verificado && usuarioId && <p className="text-xs text-slate-500">El estado previo de la oferta no se pudo verificar completamente.</p>}
    <ConfirmacionAccion abierto={confirmandoIA} titulo="Preparación con IA" mensaje="¿Querés que la IA prepare una postulación para esta oferta? Según el modo configurado, podría enviarse automáticamente." confirmar="Solicitar preparación" onConfirmar={ejecutarIA} onCancelar={() => setConfirmandoIA(false)}/>
    {manual && <ModalPostulacionManual empleo={empleo} onCerrar={() => setManual(false)} onExito={(resultado) => { setManual(false); setPostulacionId(resultado?.id || null); setGuardado(false); setTrabajo(null); }}/>}</div>;
}
