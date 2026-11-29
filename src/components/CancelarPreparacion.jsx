import { useState } from 'react';
import ConfirmacionAccion from './ConfirmacionAccion';
import { avisar, cancelarPreparacion, pertenecePendientes } from '../services/postulacionesService';

export default function CancelarPreparacion({ preparacion, onCancelada, disabled = false, className = '' }) {
  const [confirmacion, setConfirmacion] = useState(null);
  const [excluir, setExcluir] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  async function consultar() {
    setOcupado(true); setExcluir(false);
    try { setConfirmacion(await pertenecePendientes(preparacion.empleoId)); }
    catch (e) { avisar(e.message, 'error'); }
    finally { setOcupado(false); }
  }
  async function cancelar(quitar) {
    setOcupado(true);
    try {
      const resultado = await cancelarPreparacion(preparacion.id, quitar, excluir);
      setConfirmacion(null);
      avisar(resultado?.estado === 'CancelacionSolicitada' ? 'Se solicitó detener la preparación.' : 'Preparación cancelada.', resultado?.estado === 'CancelacionSolicitada' ? 'info' : 'neutro');
      await onCancelada?.(resultado);
    } catch (e) { avisar(e.message, 'error'); }
    finally { setOcupado(false); }
  }
  return <>
    <button type="button" disabled={disabled || ocupado} onClick={consultar} className={`${className} !border-red-200 !bg-red-50 !text-red-700 hover:!bg-red-100 disabled:opacity-50`}>{ocupado ? 'Consultando…' : 'Cancelar preparación'}</button>
    <ConfirmacionAccion abierto={confirmacion !== null} titulo="Cancelar preparación" peligro ocupado={ocupado}
      mensaje={confirmacion ? 'Si conservás la oferta, el agente esperará 24 horas antes de volver a elegirla. Si la quitás, no se aplica ninguna espera.' : preparacion.fuenteOferta === 'Recomendaciones' ? 'El agente esperará 24 horas antes de volver a seleccionar esta oferta. Podés solicitarla vos en cualquier momento.' : '¿Querés cancelar la preparación de esta oferta?'}
      opcion={<label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={excluir} onChange={(e) => setExcluir(e.target.checked)} disabled={ocupado} className="mt-1 accent-red-600"/><span>No me interesa. No volver a seleccionarla automáticamente hasta que yo lo autorice.</span></label>}
      confirmar={excluir ? 'Cancelar y excluir' : confirmacion ? 'Cancelar y quitar' : 'Cancelar preparación'} alternativa={confirmacion && !excluir ? 'Cancelar y conservar' : undefined}
      onConfirmar={() => cancelar(confirmacion === true || excluir)} onAlternativa={() => cancelar(false)} onCancelar={() => setConfirmacion(null)}/>
  </>;
}
