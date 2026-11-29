import { useEffect, useState } from 'react';
import axios from 'axios';
import { notificarCambioOfertas } from '../services/postulacionesService';
import { LoaderCircle, Save } from 'lucide-react';

const url = '/api/postulaciones/configuracion/me';
const opciones = [
  ['Desactivada', 'Desactivada', 'El agente no busca ni prepara ofertas por su cuenta. Podés postularte manualmente o pedir ayuda a la IA.', 'border-slate-300 bg-slate-100 text-slate-700', 'border-slate-500 ring-slate-300'],
  ['Asistida', 'Asistida', 'El agente busca ofertas y prepara las propuestas. Vos revisás y autorizás cada envío.', 'border-amber-200 bg-amber-50 text-amber-900', 'border-amber-500 ring-amber-200'],
  ['Automatica', 'Automática', 'El agente selecciona y envía postulaciones respetando tus límites. Si necesita cambiar tu CV, primero pide tu aprobación.', 'border-emerald-200 bg-emerald-50 text-emerald-900', 'border-emerald-600 ring-emerald-200'],
];
const ordenes = [['Prioridad', 'Prioridad calculada'], ['Compatibilidad', 'Compatibilidad'], ['FechaCierre', 'Fecha de cierre'], ['Antiguos', 'Más antiguas'], ['Recientes', 'Más recientes'], ['Manual', 'Orden manual (elegido por vos)']];
const campo = 'mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100';
const errorLegible = (e) => e.response?.data?.message || e.response?.data?.mensaje || 'No se pudo completar la operación. Comprobá que las APIs estén disponibles.';

export default function ConfiguracionPostulaciones() {
  const [datos, setDatos] = useState(null);
  const [original, setOriginal] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  useEffect(() => {
    let activo = true;
    axios.get(url, { withCredentials: true })
      .then(({ data }) => { if (activo) { setDatos(data); setOriginal(JSON.stringify(data)); } })
      .catch((e) => { if (activo) setError(errorLegible(e)); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, []);
  function editar(nombre, valor) { setDatos((v) => ({ ...v, [nombre]: valor })); setError(''); setExito(''); }
  async function guardar(e) {
    e.preventDefault(); if (guardando || !datos) return;
    if (datos.compatibilidadMinima < 10 || datos.compatibilidadMinima > 100) { setError('La compatibilidad debe estar entre 10 y 100 %.'); return; }
    if (datos.limiteDiario < 1 || datos.limiteDiario > 15) { setError('El límite diario debe estar entre 1 y 15.'); return; }
    setGuardando(true); setError(''); setExito('');
    try {
        const { data } = await axios.put(url, datos, { withCredentials: true });
      notificarCambioOfertas('configuracion-agente');
      setDatos(data); setOriginal(JSON.stringify(data)); setExito('Configuración guardada correctamente.');
      window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'Configuración guardada correctamente.' } }));
    } catch (e) { setError(errorLegible(e)); }
    finally { setGuardando(false); }
  }
  return <main className="min-h-screen bg-slate-50 pb-20">
    <section className="bg-gradient-to-r from-primary-700 via-primary-600 to-accent-700 px-5 py-10 text-white"><div className="mx-auto max-w-4xl"><p className="text-sm font-medium text-primary-100">Mi cuenta</p><h1 className="mt-2 text-3xl font-extrabold">Configuración de postulaciones</h1><p className="mt-2 text-primary-100">Definí cómo puede actuar el agente de postulaciones.</p></div></section>
    <div className="mx-auto max-w-4xl px-5 pt-8">{cargando ? <div role="status" className="flex gap-2"><LoaderCircle className="animate-spin"/>Cargando configuración...</div> : !datos ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error || 'No se pudo cargar la configuración.'}</div> :
      <form onSubmit={guardar} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <fieldset className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5" disabled={guardando}>
          <legend className="px-2 text-base font-bold text-slate-900">1. Modalidad de postulación</legend>
          <p className="text-xs leading-relaxed text-slate-600">Elegí cuánto control querés tener sobre la preparación y el envío de postulaciones.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {opciones.map(([v, titulo, descripcion, tono, seleccionado]) => <label key={v} className={`relative flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border-2 p-4 transition-colors ${datos.modo === v ? `${tono} ${seleccionado} ring-2` : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}>
              <span className="flex items-center justify-between gap-2 text-sm font-semibold"><span className={`rounded-md border px-2 py-1 text-xs ${tono}`}>{titulo}</span><input type="radio" name="modo-postulaciones" value={v} checked={datos.modo === v} onChange={() => editar('modo', v)} className="h-4 w-4 shrink-0 accent-current"/></span>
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
            <input type="number" min="10" max="100" value={datos.compatibilidadMinima} onChange={(e) => editar('compatibilidadMinima', Number(e.target.value))} className={campo}/>
            <span className="mt-1 text-[11px] font-normal text-slate-500">Entre 10% y 100%.</span>
          </label>
          <label className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-800">Límite diario
            <span className="mt-1 flex-1 text-xs font-normal leading-relaxed text-slate-600">Cantidad máxima de ofertas que el agente puede postular o dejar listas para tu aprobación por día.</span>
            <input type="number" min="1" max="15" value={datos.limiteDiario} onChange={(e) => editar('limiteDiario', Number(e.target.value))} className={campo}/>
            <span className="mt-1 text-[11px] font-normal text-slate-500">Entre 1 y 15. Las propuestas canceladas liberan cupo.</span>
          </label>
          <label className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-800">Orden de ofertas pendientes
            <span className="mt-1 flex-1 text-xs font-normal leading-relaxed text-slate-600">Define cuál de tus ofertas guardadas se procesa primero. El orden manual permite acomodarlas a tu gusto.</span>
            <select value={datos.ordenPendientes || 'Prioridad'} onChange={(e) => editar('ordenPendientes', e.target.value)} className={campo}>{ordenes.map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select>
            <span className="mt-1 text-[11px] font-normal text-slate-500">Las recomendaciones siempre se ordenan por compatibilidad.</span>
          </label>
          </div>
        </fieldset>
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3 text-xs leading-relaxed text-slate-700">
          <p className="font-semibold text-slate-900">Cómo se seleccionan las ofertas</p>
          <p className="mt-1">Primero se procesan tus ofertas pendientes. Cuando no quedan pendientes procesables, el agente busca recomendaciones que alcancen la compatibilidad mínima. Se respetan tus exclusiones y el cupo diario.</p>
          <p className="mt-1">Las postulaciones que solicitás por tu cuenta no consumen el cupo autónomo. «No me interesa» evita que se vuelva a seleccionar una oferta automáticamente.</p>
        </div>
        <p className="text-xs text-slate-500">Las preferencias laborales y la zona horaria existentes se conservarán al guardar.</p>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {exito && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{exito}</p>}
        <div className="flex justify-end"><button type="submit" disabled={guardando || JSON.stringify(datos) === original} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{guardando ? <LoaderCircle size={17} className="animate-spin"/> : <Save size={17}/>}Guardar configuración</button></div>
      </form>}</div>
  </main>;
}
