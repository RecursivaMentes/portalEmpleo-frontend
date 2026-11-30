import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X, LoaderCircle } from 'lucide-react';
import { obtenerPropuestaCv, resolverPropuestaCv } from '../services/chatbotService';
import { obtenerCv } from '../services/cvsService';
import { avisar } from '../services/postulacionesService';

// LCS por líneas, acotado para no bloquear la interfaz con CV muy largos.
function compararLineas(original, propuesto) {
  const a = (original || '').split('\n'), b = (propuesto || '').split('\n');
  const x = new Set(), y = new Set();
  if (a.length * b.length <= 200000) {
    const m = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
      m[i][j] = a[i] === b[j] ? m[i+1][j+1]+1 : Math.max(m[i+1][j], m[i][j+1]);
    let i = 0, j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { x.add(i++); y.add(j++); }
      else if (m[i+1][j] >= m[i][j+1]) i++; else j++;
    }
  } else {
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) { x.add(i); y.add(i); i++; }
    let j = a.length-1, k = b.length-1;
    while (j >= i && k >= i && a[j] === b[k]) { x.add(j--); y.add(k--); }
  }
  return [a.map((texto,i) => ({ texto, cambio: !x.has(i) })), b.map((texto,i) => ({ texto, cambio: !y.has(i) }))];
}

export default function RevisionCvChat({ chatId, propuestaId, onCerrar, onResuelta }) {
  const [propuesta, setPropuesta] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [intento, setIntento] = useState(0);
  const [vigencia, setVigencia] = useState({ estado: 'consultando', mensaje: '' });
  const cierre = useRef(null);
  useEffect(() => {
    const controlador = new AbortController();
    const cargar = async () => {
      try {
        const data = await obtenerPropuestaCv(chatId, propuestaId, controlador.signal);
        if (controlador.signal.aborted) return;
        setPropuesta(data);
        if (data.estado !== 'Pendiente') { setVigencia({ estado: 'resuelta', mensaje: '' }); return; }
        try {
          const cv = await obtenerCv(data.cvId, controlador.signal);
          if (controlador.signal.aborted) return;
          const normalizar = texto => String(texto ?? '').replace(/\r\n?/g, '\n');
          const vigente = cv.version === data.versionOriginal && normalizar(cv.textoPlano) === normalizar(data.textoOriginal);
          setVigencia(vigente ? { estado: 'vigente', mensaje: '' } : { estado: 'conflicto', mensaje: 'El CV fue modificado después de generar esta propuesta. No se puede aplicar sobre una versión anterior. Descartá la propuesta y pedí una nueva.' });
        } catch (err) {
          if (!controlador.signal.aborted) setVigencia(err.response?.status === 404
            ? { estado: 'conflicto', mensaje: 'El CV ya no está disponible. Descartá esta propuesta.' }
            : { estado: 'error', mensaje: 'No se pudo comprobar la versión actual del CV. Reintentá antes de aprobar.' });
        }
      } catch (err) { if (!controlador.signal.aborted) setError(err.message || 'No se pudo consultar la propuesta.'); }
    };
    void cargar();
    return () => controlador.abort();
  }, [chatId, propuestaId, intento]);
  useEffect(() => {
    cierre.current?.focus();
    const escape = e => { if (e.key === 'Escape' && !ocupado) onCerrar(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [ocupado, onCerrar]);
  const diferencias = useMemo(() => compararLineas(propuesta?.textoOriginal, propuesta?.textoPropuesto), [propuesta]);
  async function resolver(aprobar) {
    if (ocupado || propuesta?.estado !== 'Pendiente' || (aprobar && vigencia.estado !== 'vigente')) return;
    setOcupado(true); setError('');
    try {
      const r = await resolverPropuestaCv(chatId, propuestaId, aprobar);
      setPropuesta(prev => ({ ...prev, estado: r.estado }));
      onResuelta(propuestaId, r.estado);
      avisar(r.estado === 'Aplicada' ? 'Cambios del CV guardados.' : 'Propuesta descartada.', r.estado === 'Aplicada' ? 'exito' : 'neutro');
      if (r.estado === 'Aplicada') window.dispatchEvent(new CustomEvent('chat-respondio', { detail: { cvModificado: true } }));
    } catch (err) { setError(err.message || 'No se pudo resolver la propuesta.'); avisar(err.message || 'No se pudo resolver la propuesta.', 'error'); }
    finally { setOcupado(false); }
  }
  return createPortal(<div className="fixed inset-0 z-[260] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6">
    <section role="dialog" aria-modal="true" aria-label="Revisar cambios de CV" className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
      <header className="flex shrink-0 items-start gap-3 border-b border-violet-100 bg-violet-50 px-5 py-4"><Sparkles size={21} className="text-violet-700"/><div className="flex-1"><h2 className="font-bold text-slate-900">Revisá los cambios del CV</h2><p className="text-sm text-slate-600">{propuesta?.titulo || 'Propuesta del Chatbot'}</p></div><button ref={cierre} type="button" disabled={ocupado} onClick={onCerrar} aria-label="Cerrar" className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed"><X size={20}/></button></header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-3">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!propuesta && !error && <p role="status" className="flex gap-2 text-sm text-slate-600"><LoaderCircle size={17} className="animate-spin"/> Consultando propuesta…</p>}
        {!propuesta && error && <button type="button" className="accion-secundaria rounded-lg px-3 py-2 text-sm" onClick={() => { setError(''); setIntento(i=>i+1); }}>Reintentar</button>}
        {propuesta && <>
          {propuesta.estado === 'Pendiente' && vigencia.estado !== 'vigente' && <div role={vigencia.estado === 'consultando' ? 'status' : 'alert'} className={`rounded-xl border-l-4 p-4 text-sm leading-relaxed ${vigencia.estado === 'consultando' ? 'border-slate-300 bg-slate-50 text-slate-600' : 'border-red-600 bg-red-50 text-red-900'}`}>
            {vigencia.estado !== 'consultando' && <p className="mb-1 text-base font-bold">{vigencia.estado === 'conflicto' ? 'Propuesta desactualizada · No se puede aprobar' : 'No se pudo verificar el CV'}</p>}
            {vigencia.estado === 'consultando' ? 'Comprobando la versión actual del CV…' : vigencia.mensaje}
            {vigencia.estado === 'error' && <button type="button" className="ml-2 cursor-pointer font-semibold underline" onClick={() => {setVigencia({ estado: 'consultando', mensaje: '' }); setError(''); setIntento(i => i+1);}}>Reintentar</button>}
          </div>}
          <p className="text-sm text-slate-600">Las líneas rojas se eliminan o reemplazan; las verdes se agregan o modifican. Revisá que los datos sean reales. Aprobar el CV no envía ninguna postulación.</p>
          <div className="grid gap-3 md:grid-cols-2">{diferencias.map((lineas, lado) => <div key={lado} className="min-w-0 rounded-xl border border-slate-200"><h3 className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold">{lado ? 'Propuesta' : 'Original'}</h3><div className="p-2 text-sm leading-relaxed">{lineas.map((l,i) => <div key={i} className={`min-h-5 whitespace-pre-wrap break-words rounded px-1 ${l.cambio ? lado ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900' : 'text-slate-700'}`}>{l.cambio ? (lado ? '+ ' : '− ') : ''}{l.texto}</div>)}</div></div>)}</div>
          {propuesta.estado !== 'Pendiente' && <p className={`rounded-lg p-3 text-sm font-medium ${propuesta.estado === 'Aplicada' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{propuesta.estado === 'Aplicada' ? 'Propuesta aplicada.' : 'Propuesta descartada.'}</p>}
        </>}
      </div>
      {error && propuesta && <p role="alert" className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 p-4"><button type="button" disabled={ocupado} onClick={onCerrar} className="accion-informativa rounded-lg px-3 py-2 text-sm">Cerrar</button>{propuesta?.estado === 'Pendiente' && <><button type="button" disabled={ocupado} onClick={() => resolver(false)} className="accion-peligro rounded-lg px-3 py-2 text-sm">Descartar cambios</button><button type="button" disabled={ocupado || vigencia.estado !== 'vigente'} onClick={() => resolver(true)} className="accion-principal rounded-lg px-3 py-2 text-sm">{ocupado ? 'Procesando…' : 'Aprobar y guardar'}</button></>}</footer>
    </section>
  </div>, document.body);
}
