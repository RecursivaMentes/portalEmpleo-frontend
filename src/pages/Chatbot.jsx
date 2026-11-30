import { useState, useEffect, useRef } from 'react';
import { Bot, Menu, MessageSquare, Plus, Send, X, Pencil, Trash2, Search, Sparkles, LoaderCircle } from 'lucide-react';
import { listarChats, crearChat, obtenerMensajes, enviarMensaje, renombrarChat, eliminarChat, listarPropuestasCv } from '../services/chatbotService';
import ConfirmacionAccion from '../components/ConfirmacionAccion';
import RevisionCvChat from '../components/RevisionCvChat';

const formatearFecha = (f) => new Date(f).toLocaleString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function TextoAsistente({ contenido }) {
    const negritas = texto => texto.split(/(\*\*[^*]+\*\*)/g).map((parte,i) => parte.startsWith('**') && parte.endsWith('**') ? <strong key={i}>{parte.slice(2,-2)}</strong> : parte);
    return <div className="break-words whitespace-normal space-y-1">{String(contenido || '').split('\n').map((linea,i) => {
        if (!linea.trim()) return <div key={i} className="h-1"/>;
        if (/^#{1,3}\s/.test(linea)) return <p key={i} className="font-semibold text-slate-900">{negritas(linea.replace(/^#{1,3}\s+/,''))}</p>;
        if (/^[-*]\s/.test(linea)) return <p key={i} className="pl-2">• {negritas(linea.slice(2))}</p>;
        return <p key={i}>{negritas(linea)}</p>;
    })}</div>;
}

const Chatbot=({ onCerrar, peticion, visible = true })=> {
    const [chats, setChats] = useState([]);
    const [chatActivoId, setChatActivoId] = useState(null);
    const [mensajes, setMensajes] = useState([]);
    const [nuevoMensaje, setNuevoMensaje] = useState("");
    const [estaCargando, setEstaCargando] = useState(false);
    const [panelAbierto, setPanelAbierto] = useState(false);
    const [error, setError] = useState("");
    const [busqueda, setBusqueda] = useState('');
    const [editando, setEditando] = useState(null);
    const [titulo, setTitulo] = useState('');
    const [borrar, setBorrar] = useState(null);
    const [administrando, setAdministrando] = useState(false);
    const [cargandoHistorial, setCargandoHistorial] = useState(false);
    const [errorHistorial, setErrorHistorial] = useState('');
    const [cargandoLista, setCargandoLista] = useState(true);
    const [recargarLista, setRecargarLista] = useState(0);
    const [recargarHistorial, setRecargarHistorial] = useState(0);
    const [propuestas, setPropuestas] = useState([]);
    const [revisar, setRevisar] = useState(null);
    const [errorPropuestas, setErrorPropuestas] = useState('');
    const creando = useRef(false);
    const cargando = useRef(false);
    const nombreChat = c => c.titulo || `Chat del ${formatearFecha(c.fechaInicio)}`;
    const desplegarMensajesFin = useRef(null);
    const inputRef = useRef(null);
    const chatRef = useRef(null);

    useEffect(() => {
        if (!visible || revisar || borrar) return;
        const fuera = e => {
            if (!(e.target instanceof Node) || chatRef.current?.contains(e.target)) return;
            onCerrar?.();
        };
        document.addEventListener('pointerdown', fuera);
        return () => document.removeEventListener('pointerdown', fuera);
    }, [visible, revisar, borrar, onCerrar]);

    useEffect(() => {
        if (!visible || !chatActivoId || estaCargando || cargandoHistorial || errorHistorial || administrando || panelAbierto || revisar || borrar || editando) return;
        const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [visible, chatActivoId, estaCargando, cargandoHistorial, errorHistorial, administrando, panelAbierto, revisar, borrar, editando]);
    const peticionAtendida = useRef(null);

    //lista de chats al iniciar
    useEffect(() => {
        let activo = true;
        listarChats()
            .then(data => { if (activo) setChats(data); })
            .catch(err => { if (activo) setError(err.message); })
            .finally(() => { if (activo) setCargandoLista(false); });
        return () => { activo = false; };
    }, [recargarLista]);

    // para cargar los mensajes cuando el usuario cambie de chat
    useEffect(() => {
        const controlador = new AbortController();
        if (chatActivoId) {
            obtenerMensajes(chatActivoId, controlador.signal)
                .then(data => { if (!controlador.signal.aborted) setMensajes(data); })
                .catch(err => { if (!controlador.signal.aborted) setErrorHistorial(err.message); })
                .finally(() => { if (!controlador.signal.aborted) setCargandoHistorial(false); });
            listarPropuestasCv(chatActivoId, controlador.signal)
                .then(data => { if (!controlador.signal.aborted) setPropuestas(data); })
                .catch(err => { if (!controlador.signal.aborted) setErrorPropuestas(err.message); });
        }
        return () => controlador.abort();
    }, [chatActivoId, recargarHistorial]);

    // Auto-scroll al último mensaje enviado o recibido
    useEffect(() => {
        desplegarMensajesFin.current?.scrollIntoView({ behavior: 'smooth' });
    }, [mensajes]);

    // Otra pantalla pidió abrir el chat con un mensaje de partida (ej. "Modificar con chatbot" en un CV):
    // se crea una conversación nueva y el mensaje queda escrito para que la persona lo complete y lo envíe.
    useEffect(() => {
        if (!peticion || peticionAtendida.current === peticion.id || estaCargando || creando.current || cargandoLista) return;
        peticionAtendida.current = peticion.id;
        if (!peticion.mensaje) return;
        // peticionAtendida evita crear dos chats cuando React ejecuta el efecto dos veces en desarrollo.
        creando.current = true;
        crearChat()
            .then(nuevo => {
                setChats(prev => [nuevo, ...prev]);
                setMensajes([]); setPropuestas([]); setErrorHistorial(''); setCargandoHistorial(true);
                setChatActivoId(nuevo.id);
                setNuevoMensaje(peticion.mensaje);
                setPanelAbierto(false);
                setTimeout(() => inputRef.current?.focus(), 350);
            })
            .catch(err => setError(err.message))
            .finally(() => { creando.current = false; });
    }, [peticion, estaCargando, cargandoLista]);

    // 3. Crear un nuevo tema de conversación
    const handleCrearNuevoChat = async () => {
        if (creando.current || estaCargando || administrando || cargandoLista) return;
        creando.current = true;
        setAdministrando(true);
        try {
            setError("");
            const nuevoChat = await crearChat();
            setChats(prev => [nuevoChat, ...prev]);
            setMensajes([]); setPropuestas([]); setErrorPropuestas(''); setErrorHistorial(''); setCargandoHistorial(true);
            setNuevoMensaje(''); setChatActivoId(nuevoChat.id);
            setPanelAbierto(false);
        } catch (err) { setError(err.message); }
        finally { creando.current = false; setAdministrando(false); }
    };

    const seleccionarChat = (id) => {
        if (estaCargando || administrando || creando.current) return;
        if (id !== chatActivoId) {
            setMensajes([]); setPropuestas([]); setNuevoMensaje(''); setError(''); setErrorPropuestas('');
            setErrorHistorial(''); setCargandoHistorial(true); setChatActivoId(id);
        }
        setPanelAbierto(false);
    };
    async function guardarTitulo(e) {
        e.preventDefault();
        if (!editando || !titulo.trim() || administrando) return;
        setAdministrando(true); setError('');
        try { await renombrarChat(editando, titulo.trim()); setChats(prev => prev.map(c => c.id === editando ? { ...c, titulo: titulo.trim() } : c)); setEditando(null); }
        catch (err) { setError(err.message); }
        finally { setAdministrando(false); }
    }
    async function confirmarEliminar() {
        if (!borrar || administrando) return;
        const id = borrar; setAdministrando(true); setError('');
        try {
            await eliminarChat(id);
            setChats(prev => prev.filter(c => c.id !== id));
            if (chatActivoId === id) { setChatActivoId(null); setMensajes([]); setPropuestas([]); setNuevoMensaje(''); setCargandoHistorial(false); }
            setBorrar(null);
        } catch (err) { setError(err.message); setBorrar(null); }
        finally { setAdministrando(false); }
    }

    // 4. Enviar mensaje. La API responde con todo el texto junto (no hay streaming):
    //    { mensajeUsuario: { id, rol, contenido, fecha }, respuesta: { id, rol, contenido, fecha } }
    const handleEnviar = async (e) => {
        e.preventDefault();
        const texto = nuevoMensaje.trim();
        if (!texto || !chatActivoId || cargando.current || creando.current || cargandoHistorial || errorHistorial || administrando) return;
        cargando.current = true;

        // Se muestra enseguida con un id temporal; al llegar la respuesta se reemplaza por el real.
        const idTemporal = `tmp-${Date.now()}`;
        setMensajes(prev => [...prev, { id: idTemporal, rol: 'Usuario', contenido: texto }]);
        setNuevoMensaje("");
        setError("");
        setEstaCargando(true); // Evita envíos dobles mientras responde la API

        try {
            const resultado = await enviarMensaje(chatActivoId, texto);

            setMensajes(prev => [
                ...prev.filter(m => m.id !== idTemporal),
                resultado.mensajeUsuario,
                resultado.respuesta,
            ]);
            if (resultado.tituloChat) setChats(prev => prev.map(c => c.id === chatActivoId ? { ...c, titulo: resultado.tituloChat } : c));
            window.dispatchEvent(new CustomEvent('chat-respondio', { detail: { perfilLaboralModificado: resultado.perfilLaboralModificado === true } }));
            try { setPropuestas(await listarPropuestasCv(chatActivoId)); setErrorPropuestas(''); }
            catch (err) { setErrorPropuestas(err.message); }
        } catch (error) {
            // El mensaje queda disponible para reintentar; no se reenvía automáticamente.
            // Si la API falla no guarda nada: se quita el mensaje y se devuelve el texto al cuadro para reintentar.
            setMensajes(prev => prev.filter(m => m.id !== idTemporal));
            setNuevoMensaje(texto);
            setError(error.message);
        } finally {
            cargando.current = false;
            setEstaCargando(false);
        }
    };

    const avatar = <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-violet-600 text-white"><Bot size={16}/></span>;

    return (
        <div ref={chatRef} className="relative flex h-full overflow-hidden bg-slate-50">
            <ConfirmacionAccion abierto={!!borrar} titulo="Eliminar conversación" mensaje="Se eliminarán sus mensajes y propuestas de CV pendientes. Los cambios de CV ya aprobados no se deshacen." confirmar="Eliminar conversación" peligro ocupado={administrando} onConfirmar={confirmarEliminar} onCancelar={() => setBorrar(null)}/>
            {revisar && <RevisionCvChat key={revisar} chatId={chatActivoId} propuestaId={revisar} onCerrar={() => setRevisar(null)} onResuelta={(id, estado) => setPropuestas(prev => prev.map(p => p.id === id ? {...p, estado} : p))}/> }

            {/* PANEL IZQUIERDO: LISTA DE CHATS */}
            <aside className={`${panelAbierto ? 'flex' : 'hidden'} absolute inset-y-0 left-0 z-20 w-[22rem] max-w-[92%] flex-col border-r border-slate-200 bg-white p-4 shadow-xl`}>
                <button disabled={estaCargando || administrando || cargandoLista} onClick={handleCrearNuevoChat} className="accion-principal flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-accent-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90">
                    <Plus size={18}/> Nuevo chat
                </button>
                <button type="button" onClick={() => setPanelAbierto(false)} className="mt-2 inline-flex cursor-pointer items-center justify-end gap-1 text-xs text-slate-500 hover:text-slate-800" aria-label="Cerrar conversaciones"><X size={15}/> Cerrar</button>
                <h3 className="mb-2 mt-6 px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Tus conversaciones</h3>
                <label className="mb-3 flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-2 text-slate-500"><Search size={15}/><input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar conversaciones" aria-label="Buscar conversaciones" className="min-w-0 flex-1 bg-transparent text-xs outline-none"/></label>
                {error && <p role="alert" className="mb-2 text-xs text-red-700">{error} <button type="button" onClick={() => { setError(''); setCargandoLista(true); setRecargarLista(n=>n+1); }} className="underline">Reintentar</button></p>}
                <ul className="flex-1 space-y-1 overflow-y-auto">
                    {cargandoLista && <li role="status" className="px-2 text-sm text-slate-500">Cargando conversaciones…</li>}
                    {!cargandoLista && chats.length === 0 && <li className="px-2 text-sm text-slate-400">Todavía no tenés conversaciones.</li>}
                    {!cargandoLista && busqueda && !chats.some(c => nombreChat(c).toLocaleLowerCase().includes(busqueda.trim().toLocaleLowerCase())) && <li className="px-2 text-xs text-slate-500">No hay conversaciones con ese título.</li>}
                    {chats.filter(c => nombreChat(c).toLocaleLowerCase().includes(busqueda.trim().toLocaleLowerCase())).map(c => (
                        <li key={c.id} className="rounded-xl border border-transparent hover:border-slate-200">
                            {editando === c.id ? <form onSubmit={guardarTitulo} className="space-y-2 p-2"><input autoFocus maxLength={100} value={titulo} onChange={e=>setTitulo(e.target.value)} aria-label="Título de la conversación" className="w-full rounded-lg border border-slate-300 p-2 text-xs"/><div className="flex gap-2"><button type="submit" disabled={administrando || !titulo.trim()} className="accion-principal rounded-lg px-2 py-1 text-xs">Guardar</button><button type="button" disabled={administrando} onClick={()=>setEditando(null)} className="accion-informativa rounded-lg px-2 py-1 text-xs">Volver</button></div></form> : <div className="flex items-center gap-1">
                            <button disabled={estaCargando || administrando} onClick={() => seleccionarChat(c.id)} className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl px-2 py-2.5 text-left text-xs transition ${chatActivoId === c.id ? 'bg-primary-50 font-semibold text-primary-700' : 'text-slate-600 hover:bg-slate-100'}`}>
                                <MessageSquare size={15} className="shrink-0"/><span className="min-w-0 flex-1 break-words line-clamp-2" title={nombreChat(c)}>{nombreChat(c)}</span>
                            </button>
                            <button type="button" disabled={estaCargando || administrando} onClick={()=>{setEditando(c.id);setTitulo(nombreChat(c));}} aria-label={`Renombrar ${nombreChat(c)}`} title="Renombrar" className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"><Pencil size={14}/></button>
                            <button type="button" disabled={estaCargando || administrando} onClick={()=>setBorrar(c.id)} aria-label={`Eliminar ${nombreChat(c)}`} title="Eliminar" className="cursor-pointer rounded p-1 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"><Trash2 size={14}/></button>
                            </div>}
                        </li>
                    ))}
                </ul>
            </aside>

            {/* PANEL DERECHO: CONVERSACIÓN ACTIVA */}
            <section className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
                    <button onClick={() => setPanelAbierto(v => !v)} aria-label="Ver conversaciones" className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Menu size={20}/></button>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-violet-600 text-white"><Bot size={20}/></span>
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800" title={chats.find(c=>c.id===chatActivoId)?.titulo || "Asistente de empleo"}>{chats.find(c=>c.id===chatActivoId)?.titulo || "Asistente de empleo"}</p>
                    {onCerrar && <button onClick={onCerrar} aria-label="Cerrar chat" className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button>}
                </div>

                {chatActivoId ? (
                    <>
                        {/* Mensajes */}
                        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-6 md:px-6">
                            {cargandoHistorial && <div role="status" className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle size={16} className="animate-spin"/> Cargando mensajes…</div>}
                            {errorHistorial && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{errorHistorial} <button type="button" onClick={() => {setErrorHistorial('');setCargandoHistorial(true);setRecargarHistorial(n=>n+1);}} className="underline">Reintentar historial</button></p>}
                            {errorPropuestas && <p role="status" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">No se pudieron consultar las propuestas de CV. <button type="button" disabled={estaCargando} onClick={() => {setErrorPropuestas('');setErrorHistorial('');setCargandoHistorial(true);setRecargarHistorial(n=>n+1);}} className="underline">Reintentar</button></p>}
                            {mensajes.map((m, index) => {
                                const esUsuario = m.rol === 'Usuario';
                                return (
                                    <div key={m.id || index} className={`flex items-end gap-2 ${esUsuario ? 'justify-end' : 'justify-start'}`}>
                                        {!esUsuario && avatar}
                                        <div className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm md:max-w-[70%] ${esUsuario ? 'rounded-br-sm bg-primary-600 text-white' : 'rounded-bl-sm border border-slate-200 bg-white text-slate-700'}`}>
                                            {esUsuario ? <span className="break-words">{m.contenido}</span> : <TextoAsistente contenido={m.contenido}/>}
                                            {!esUsuario && propuestas.filter(p=>p.mensajeId===m.id).map(p => <div key={p.id} className="mt-3 space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-slate-700"><p className="flex items-center gap-1 font-semibold text-violet-800"><Sparkles size={14}/> Propuesta de CV</p><p className="break-words">{p.titulo}</p><p className={p.estado === 'Aplicada' ? 'text-emerald-700' : p.estado === 'Descartada' ? 'text-slate-500' : 'text-amber-800'}>{p.estado === 'Pendiente' ? 'Requiere tu aprobación' : p.estado}</p><button type="button" disabled={estaCargando} onClick={()=>setRevisar(p.id)} className="accion-ia-secundaria w-full cursor-pointer rounded-lg px-2 py-1.5 font-semibold disabled:cursor-not-allowed"><Sparkles size={13} className="inline"/> {p.estado === 'Pendiente' ? 'Revisar cambios' : 'Ver comparación'}</button></div>)}
                                        </div>
                                    </div>
                                );
                            })}
                            {estaCargando && (
                                <div className="flex items-end gap-2">
                                    {avatar}
                                    <div className="flex gap-1 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-3 shadow-sm" aria-label="El asistente está escribiendo">
                                        {[0, 150, 300].map(d => <span key={d} style={{ animationDelay: `${d}ms` }} className="h-2 w-2 animate-bounce rounded-full bg-slate-400"/>)}
                                    </div>
                                </div>
                            )}
                            <div ref={desplegarMensajesFin} />
                        </div>

                        {/* Input de Envío */}
                        <div className="border-t border-slate-200 bg-white px-4 py-3">
                            {error && <p role="alert" className="mx-auto mb-2 max-w-3xl rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                            <form onSubmit={handleEnviar} className="mx-auto flex max-w-3xl items-center gap-2">
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={nuevoMensaje}
                                    onChange={(e) => setNuevoMensaje(e.target.value)}
                                    placeholder="Escribí un mensaje..."
                                    disabled={estaCargando || cargandoHistorial || !!errorHistorial || administrando}
                                    maxLength={4000}
                                    className="flex-1 rounded-full border border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-800 outline-none transition focus:border-primary-400 focus:bg-white focus:ring-4 focus:ring-primary-100 disabled:opacity-60"
                                />
                                <button type="submit" disabled={estaCargando || cargandoHistorial || !!errorHistorial || administrando || !nuevoMensaje.trim()} aria-label="Enviar" className="accion-ia-principal accion-ia-icono flex h-11 w-11 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-40">
                                    <Send size={18}/>
                                </button>
                            </form>
                        </div>
                    </>
                ) : (
                    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-violet-600 text-white shadow-lg"><Bot size={32}/></span>
                        <h2 className="mt-5 text-xl font-bold text-slate-800">¿En qué te puedo ayudar?</h2>
                        <p className="mt-2 max-w-md text-sm text-slate-500">Creá una conversación nueva o elegí una existente para hablar con el asistente.</p>
                        {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                        <button disabled={estaCargando || administrando || cargandoLista} onClick={handleCrearNuevoChat} className="accion-principal mt-6 flex cursor-pointer items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-700"><Plus size={18}/> Empezar un chat</button>
                    </div>
                )}
            </section>
        </div>
    );
}
export default Chatbot;
