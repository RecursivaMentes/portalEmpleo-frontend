import { useEffect, useState } from 'react';
import { clienteHttp as axios } from '../services/clienteHttp';
import { useLocation, useSearchParams } from 'react-router-dom';
import { notificarCambioOfertas } from '../services/postulacionesService';
import { ChevronDown, ChevronUp, LoaderCircle, Save, Settings2 } from 'lucide-react';

const url = '/api/postulaciones/configuracion/me';
const modos = [
  ['Desactivada', 'Desactivada', 'El agente no busca ni prepara ofertas por su cuenta. Podés postularte manualmente o pedir ayuda a la IA.', 'border-slate-300 bg-slate-100 text-slate-700', 'border-slate-500 ring-slate-300'],
  ['Asistida', 'Asistida', 'El agente busca ofertas y prepara las propuestas. Vos revisás y autorizás cada envío.', 'border-amber-200 bg-amber-50 text-amber-900', 'border-amber-500 ring-amber-200'],
  ['Automatica', 'Automática', 'El agente selecciona y envía postulaciones respetando tus límites. Si necesita cambiar tu CV, primero pide tu aprobación.', 'border-emerald-200 bg-emerald-50 text-emerald-900', 'border-emerald-600 ring-emerald-200'],
];
const ordenes = [['Prioridad', 'Prioridad'], ['Compatibilidad', 'Compatibilidad'], ['FechaCierre', 'Fecha de cierre'], ['Antiguos', 'Más antiguas'], ['Recientes', 'Más recientes'], ['Manual', 'Orden manual']];
const campo = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100';
const errorApi = (err) => err.response?.data?.message || err.response?.data?.mensaje || 'No se pudo completar la operación. Revisá la conexión con las APIs.';

export default function ConfiguracionAgenteCompacta({ alGuardar }) {
  const [parametros, setParametros] = useSearchParams();
  const { key: claveNavegacion } = useLocation();
  const abrirConfiguracion = parametros.get('configuracion') === '1';
  const [expandidaLocal, setExpandidaLocal] = useState(false);
  const expandida = abrirConfiguracion || expandidaLocal;

  useEffect(() => {
    if (!abrirConfiguracion) return;
    const cuadro = window.requestAnimationFrame(() => {
      document.getElementById('configuracion-agente')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(cuadro);
  }, [abrirConfiguracion, claveNavegacion]);

  function alternarConfiguracion() {
    setExpandidaLocal(!expandida);
    if (abrirConfiguracion) {
      const siguientes = new URLSearchParams(parametros);
      siguientes.delete('configuracion');
      setParametros(siguientes, { replace: true });
    }
  }
  const [datos, setDatos] = useState(null);
  const [original, setOriginal] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let activo = true;
    axios.get(url, { withCredentials: true })
      .then(({ data }) => {
        if (!activo) return;
        setDatos(data); setOriginal(JSON.stringify(data));
      })
      .catch((err) => { if (activo) setError(errorApi(err)); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, []);

  function cambiar(campoNombre, valor) {
    setDatos((actual) => ({ ...actual, [campoNombre]: valor }));
    setError('');
  }

  async function guardar(evento) {
    evento.preventDefault();
    if (guardando || !datos) return;
    if (datos.compatibilidadMinima < 10 || datos.compatibilidadMinima > 100) {
      setError('La compatibilidad mínima debe estar entre 10 y 100 %.'); return;
    }
    if (datos.limiteDiario < 1 || datos.limiteDiario > 15) {
      setError('El límite diario debe estar entre 1 y 15.'); return;
    }
    setGuardando(true); setError('');
    try {
        const { data } = await axios.put(url, datos, { withCredentials: true });
      notificarCambioOfertas('configuracion-agente');
      setDatos(data); setOriginal(JSON.stringify(data));
      window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'Configuración de postulaciones guardada.', tipo: 'exito' } }));
      await alGuardar?.();
    } catch (err) { setError(errorApi(err)); }
    finally { setGuardando(false); }
  }

  return <section id="configuracion-agente" className="mb-5 scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
    <button type="button" aria-expanded={expandida} aria-controls="configuracion-agente-contenido" onClick={alternarConfiguracion} className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900"><Settings2 size={18} className="shrink-0 text-primary-600" />Configuración de postulaciones <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${modos.find(([v]) => v === datos?.modo)?.[3] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>{cargando ? 'Cargando...' : datos?.modo === 'Automatica' ? 'Automática' : datos?.modo || 'No disponible'}</span></span>
      {expandida ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
    </button>
    {expandida && <div id="configuracion-agente-contenido" className="border-t border-slate-200 px-4 py-4">
      {cargando ? <p role="status" className="flex items-center gap-2 text-sm text-slate-600"><LoaderCircle size={17} className="animate-spin"/>Cargando configuración...</p> : !datos ? <p role="alert" className="text-sm text-red-700">{error || 'No se pudo consultar la configuración.'}</p> :
      <form onSubmit={guardar} className="space-y-3">
        <fieldset className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5" disabled={guardando}>
          <legend className="px-2 text-base font-bold text-slate-900">1. Modalidad de postulación</legend>
          <p className="text-xs leading-relaxed text-slate-600">Elegí cuánto control querés tener sobre la preparación y el envío de postulaciones.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {modos.map(([v, titulo, descripcion, tono, seleccionado]) => <label key={v} className={`relative flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border-2 p-4 transition-colors ${datos.modo === v ? `${tono} ${seleccionado} ring-2` : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}>
              <span className="flex items-center justify-between gap-2 text-sm font-semibold"><span className={`rounded-md border px-2 py-1 text-xs ${tono}`}>{titulo}</span><input type="radio" name="modo-postulaciones" value={v} checked={datos.modo === v} onChange={() => cambiar('modo', v)} className="h-4 w-4 shrink-0 accent-current"/></span>
              <span className="text-xs leading-relaxed text-slate-700">{descripcion}</span><span className="mt-auto text-[11px] font-semibold text-slate-600">{datos.modo === v ? 'Seleccionada' : 'Seleccionar modalidad'}</span>
            </label>)}
          </div>
        </fieldset>
        <fieldset disabled={guardando} className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
          <legend className="px-2 text-base font-bold text-slate-900">2. Límites y orden de selección</legend>
          <p className="text-xs leading-relaxed text-slate-600">Definí cuántas ofertas puede procesar el agente y cómo debe elegirlas.</p>
          <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-800">Compatibilidad mínima (%)
            <span className="mt-1 flex-1 text-xs font-normal leading-relaxed text-slate-600">Porcentaje mínimo para que el agente seleccione una recomendación. No afecta las ofertas pendientes.</span>
            <input type="number" min="10" max="100" value={datos.compatibilidadMinima} onChange={(e) => cambiar('compatibilidadMinima', Number(e.target.value))} className={campo}/>
            <span className="mt-1 text-[11px] font-normal text-slate-500">Entre 10% y 100%.</span>
          </label>
          <label className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-800">Límite diario
            <span className="mt-1 flex-1 text-xs font-normal leading-relaxed text-slate-600">Cantidad máxima de ofertas que el agente puede postular o dejar listas para tu aprobación por día.</span>
            <input type="number" min="1" max="15" value={datos.limiteDiario} onChange={(e) => cambiar('limiteDiario', Number(e.target.value))} className={campo}/>
            <span className="mt-1 text-[11px] font-normal text-slate-500">Entre 1 y 15. Las propuestas canceladas liberan cupo.</span>
          </label>
          <label className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-800">Orden de ofertas pendientes
            <span className="mt-1 flex-1 text-xs font-normal leading-relaxed text-slate-600">Define cuál de tus ofertas guardadas se procesa primero. El orden manual permite acomodarlas a tu gusto.</span>
            <select value={datos.ordenPendientes || 'Prioridad'} onChange={(e) => cambiar('ordenPendientes', e.target.value)} className={campo}>{ordenes.map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select>
            <span className="mt-1 text-[11px] font-normal text-slate-500">Las recomendaciones siempre se ordenan por compatibilidad.</span>
          </label>
          </div>
        </fieldset>
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">
          <p className="font-semibold text-slate-900">Cómo se seleccionan las ofertas</p>
          <p className="mt-1">Primero se procesan tus ofertas pendientes. Cuando no quedan pendientes procesables, el agente busca recomendaciones que alcancen la compatibilidad mínima. Se respetan tus exclusiones y el cupo diario.</p>
          <p className="mt-1">Las postulaciones que solicitás por tu cuenta no consumen el cupo autónomo. «No me interesa» evita que se vuelva a seleccionar una oferta automáticamente.</p>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end"><button type="submit" disabled={guardando || JSON.stringify(datos) === original} className="accion-principal inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">{guardando ? <LoaderCircle size={16} className="animate-spin"/> : <Save size={16}/>}Guardar cambios</button></div>
      </form>}
    </div>}
  </section>;
}
