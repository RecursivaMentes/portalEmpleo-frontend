import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Routes, Route, NavLink, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Briefcase, Target, FileText, ClipboardList, ChevronDown, BriefcaseBusiness, User, UserCircle, LogOut, LogIn, Lock } from 'lucide-react';
// Las páginas se cargan bajo demanda.
import ModalAutenticacion from './components/Autenticacion';
import AvisosGlobales from './components/Avisos';
import { cerrarSesionUsuario, obtenerUsuarioIdActual,obtenerDatosPersonales } from './services/usuariosService';
import Notificaciones from './components/Notificaciones';
import ActividadPostulacionesIA from './components/ActividadPostulacionesIA';
import { contarAprobaciones, avisar } from './services/postulacionesService';
import { iniciarTiempoReal, canalDisponible } from './services/signalrService';
import DisponibilidadServicios from './components/DisponibilidadServicios';

const Empleos = lazy(() => import('./pages/Empleos'));
const Recomendaciones = lazy(() => import('./pages/Recomendaciones'));
const IniciarSesion = lazy(() => import('./pages/IniciarSesion'));
const Registrarse = lazy(() => import('./pages/Registrarse'));
const Chatbot = lazy(() => import('./pages/Chatbot'));
const Cvs = lazy(() => import('./pages/Cvs'));
import FormDatosPersonales from './components/FormDatosPersonales';
const Postulaciones = lazy(() => import('./pages/Postulaciones'));

const PerfilLaboral = lazy(() => import('./pages/PerfilLaboral'));
const CambiarContrasena = lazy(() => import('./pages/CambiarContrasena'));
const RecuperarContrasena = lazy(() => import('./pages/RecuperarContrasena'));

function CargaPagina({ chat = false }) {
  return <div role="status" aria-label={chat ? 'Cargando Chatbot' : 'Cargando página'} className="mx-auto w-full max-w-6xl space-y-5 px-5 py-8 animate-pulse">
    <div className="h-7 w-2/5 rounded-lg bg-slate-200"/><div className="h-4 w-3/5 rounded bg-slate-100"/>
    <div className={chat ? 'space-y-3' : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'}>{Array.from({ length: chat ? 3 : 6 }, (_, i) => <div key={i} className="h-32 rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="h-4 w-3/4 rounded bg-slate-200"/><div className="mt-4 h-3 w-1/2 rounded bg-slate-100"/><div className="mt-3 h-3 w-full rounded bg-slate-100"/></div>)}</div>
  </div>;
}

const enlaceBase = 'inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer';
const claseEnlace = ({ isActive }) => `${enlaceBase} ${isActive ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-primary-700 hover:border-primary-200'}`;

function MenuUsuario({ salir }) {
  const [abierto, setAbierto] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    function fuera(e) { if (!menuRef.current?.contains(e.target)) setAbierto(false); }
    function escapar(e) { if (e.key === 'Escape') setAbierto(false); }
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', escapar);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', escapar); };
  }, [abierto]);
  const opciones = [
    ['/perfil/datos', 'Datos personales', User],
    ['/perfil/laboral', 'Perfil laboral', BriefcaseBusiness],
    ['/perfil/seguridad', 'Cambiar contraseña', Lock],
    ['/cvs', 'Mis CV', FileText],
  ];
  return <div className="relative ml-auto" ref={menuRef} onMouseEnter={() => setAbierto(true)} onMouseLeave={() => setAbierto(false)} >
    <button type="button" aria-label="Menú de usuario" aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto(true)} className={`${enlaceBase} border-transparent text-slate-600 hover:text-primary-700`}><UserCircle size={23}/><span className="hidden sm:inline">Mi cuenta</span></button>
    {abierto && <div role="menu" className="absolute right-0 top-full z-50 w-52 rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
      {opciones.map(([ruta, titulo, Icono]) => <NavLink key={ruta} role="menuitem" to={ruta} onClick={() => setAbierto(false)} className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"><Icono size={16}/>{titulo}</NavLink>)}
      <div className="my-1 border-t border-slate-100"/><button role="menuitem" type="button" onClick={() => { setAbierto(false); salir(); }} className="flex w-full items-center gap-3 px-4 py-2 text-sm text-red-700 hover:bg-red-50 cursor-pointer"><LogOut size={16}/>Cerrar sesión</button>
    </div>}
  </div>;
}

function MenuPostulaciones({ proteger, usuarioId }) {
  const [cantidad, setCantidad] = useState(0);
  useEffect(() => {
    if (!usuarioId) return;
    let activo = true, ocupado = false, repetir = false;
    const consultar = async () => {
      if (!activo || document.visibilityState === 'hidden') return;
      if (ocupado) { repetir = true; return; }
      ocupado = true;
      try { const datos = await contarAprobaciones(); if (activo && Number.isInteger(datos?.cantidad)) setCantidad(datos.cantidad); }
      catch { /* Conservar la última cantidad confirmada. */ }
      finally { ocupado = false; if (repetir && activo) { repetir = false; void consultar(); } }
    };
    const inicio = window.setTimeout(consultar, 0);
    let ultima = 0;
    const reloj = window.setInterval(() => {
      if (!canalDisponible('postulaciones') || Date.now() - ultima >= 120000) { ultima = Date.now(); void consultar(); }
    }, 30000);
    window.addEventListener('recursiva:ofertas-actualizadas', consultar);
    window.addEventListener('focus', consultar);
    return () => { activo = false; clearTimeout(inicio); clearInterval(reloj); window.removeEventListener('recursiva:ofertas-actualizadas', consultar); window.removeEventListener('focus', consultar); };
  }, [usuarioId]);
  const contador = usuarioId && cantidad > 0 ? <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">{cantidad}</span> : null;
  const [abierto, setAbierto] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    function fuera(e) { if (!menuRef.current?.contains(e.target)) setAbierto(false); }
    function escapar(e) { if (e.key === 'Escape') setAbierto(false); }
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', escapar);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', escapar); };
  }, [abierto]);
  const items = [['/postulaciones/pendientes', 'Pendientes'], ['/postulaciones/aprobaciones', 'Requieren tu aprobación'], ['/postulaciones/realizadas', 'Realizadas']];
  return <div ref={menuRef} onMouseEnter={() => setAbierto(true)} onMouseLeave={() => setAbierto(false)} className="relative" >
    <button type="button" aria-label="Postulaciones" aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto(true)} className={`${enlaceBase} border-transparent text-slate-500 hover:text-primary-700 hover:border-primary-200`}><ClipboardList size={18}/>Postulaciones{contador}<ChevronDown size={14}/></button>
    {abierto && <div role="menu" className="absolute left-0 top-full z-50 w-60 rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
      {items.map(([ruta, texto]) => <NavLink key={ruta} role="menuitem" to={ruta} onClick={(e) => { proteger(e, texto); if (!e.defaultPrevented) setAbierto(false); }} className="block px-4 py-2 text-sm text-slate-700 hover:bg-primary-50">{texto}{ruta.endsWith("/aprobaciones") && contador}</NavLink>)}
    </div>}
  </div>;
}
function Pendiente({ solicitarIngreso }) {
  useEffect(() => { solicitarIngreso('Iniciá sesión para acceder a esta sección.'); }, [solicitarIngreso]);
  return <div className="mx-auto max-w-xl px-5 py-14 text-center"><p className="text-slate-700">Iniciá sesión para continuar.</p><button onClick={() => solicitarIngreso('Iniciá sesión para acceder a esta sección.')} className="mt-4 rounded-xl bg-primary-600 px-5 py-3 text-white cursor-pointer">Iniciar sesión</button></div>;
}

export default function App() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pantallaAutenticacion = ['/iniciarSesion', '/registrarse', '/recuperar-clave', '/restablecer-contrasena'].some(r => r.toLowerCase() === pathname.toLowerCase());
  const [chatAbierto, setChatAbierto] = useState(false);
  const [chatMontado, setChatMontado] = useState(false);
  const [chatPeticion, setChatPeticion] = useState(null);
  const [usuarioId, setUsuarioId] = useState(() => obtenerUsuarioIdActual());
  const [verificandoSesion, setVerificandoSesion] = useState(true);
  const [modal, setModal] = useState({ abierto: false, motivo: '' });
  const pedirLogin = useCallback((motivo = 'Iniciá sesión para continuar.') => setModal({ abierto: true, motivo }), []);
  const cerrarModal = useCallback(() => setModal({ abierto: false, motivo: '' }), []);
  useEffect(() => { if (pantallaAutenticacion || usuarioId) { const id = window.setTimeout(cerrarModal, 0); return () => window.clearTimeout(id); } }, [pantallaAutenticacion, usuarioId, cerrarModal]);

  useEffect(() => {
    let vigente = true, controlador = null, reintento = null;
    const detener = () => { window.clearTimeout(reintento); controlador?.abort(); controlador = null; };
    const verificar = async () => {
      if (!vigente || controlador) return;
      window.clearTimeout(reintento);
      const consulta = new AbortController(); controlador = consulta;
      try {
        const perfil = await obtenerDatosPersonales(consulta.signal);
        if (!vigente || consulta.signal.aborted) return;
        setUsuarioId(perfil?.id ?? null); setVerificandoSesion(false);
      } catch (err) {
        if (!vigente || consulta.signal.aborted) return;
        if (err.status === 401) { setUsuarioId(null); setVerificandoSesion(false); }
        else {
          // No confundir un fallo de conexión con una sesión vencida.
          const usuario = obtenerUsuarioIdActual();
          if (usuario) { setUsuarioId(usuario); setVerificandoSesion(false); }
          reintento = window.setTimeout(verificar, 10000);
        }
      } finally { if (controlador === consulta) controlador = null; }
    };
    const actualizar = () => { detener(); setUsuarioId(obtenerUsuarioIdActual()); setVerificandoSesion(false); };
    const recuperar = e => { if (e.detail?.servicio === 'usuarios') void verificar(); };
    void verificar();
    window.addEventListener('auth-changed', actualizar);
    window.addEventListener('storage', verificar);
    window.addEventListener('online', verificar);
    window.addEventListener('recursiva:servicio-recuperado', recuperar);
    return () => {
      vigente = false; detener();
      window.removeEventListener('auth-changed', actualizar);
      window.removeEventListener('storage', verificar);
      window.removeEventListener('online', verificar);
      window.removeEventListener('recursiva:servicio-recuperado', recuperar);
    };
  }, []);

  useEffect(() => {
    let detener = iniciarTiempoReal(usuarioId);
    const renovar = () => { detener(); detener = iniciarTiempoReal(usuarioId); };
    window.addEventListener('recursiva:sesion-renovada', renovar);
    return () => { window.removeEventListener('recursiva:sesion-renovada', renovar); detener(); };
  }, [usuarioId]);

  // Cualquier pantalla puede abrir el chat: window.dispatchEvent(new CustomEvent('abrir-chatbot', { detail: { mensaje } }))
  useEffect(() => {
    const abrir = (e) => {
      if (!usuarioId) { pedirLogin('Iniciá sesión para acceder a Chatbot.'); return; }
      setChatMontado(true);
      setChatAbierto(true);
      setChatPeticion({ id: Date.now(), mensaje: e.detail?.mensaje ?? '' });
    };
    window.addEventListener('abrir-chatbot', abrir);
    return () => window.removeEventListener('abrir-chatbot', abrir);
  }, [usuarioId, pedirLogin]);
  const chatVisible = chatAbierto && !!usuarioId;
  useEffect(() => {
    if (!chatVisible) return;
    const escapar = (e) => { if (e.key === 'Escape') setChatAbierto(false); };
    document.addEventListener('keydown', escapar);
    return () => document.removeEventListener('keydown', escapar);
  }, [chatVisible]);

  const salir = async () => {
    try { await cerrarSesionUsuario(); setChatAbierto(false); setChatMontado(false); navigate('/empleos', { replace: true }); }
    catch (error) { avisar(error.message, 'error'); }
  };
  const navegarProtegido = (e, destino) => {
    if (usuarioId) return;
    e.preventDefault();
    if (!verificandoSesion) pedirLogin(`Iniciá sesión para acceder a ${destino}.`);
  };
  const acceso = (elemento) => {
    if (verificandoSesion) return <CargaPagina/>;
    return usuarioId ? elemento : <Pendiente solicitarIngreso={pedirLogin}/>;
  };
  return <>
    <Suspense fallback={<CargaPagina/>}><Routes>
      <Route path="/iniciarSesion" element={<IniciarSesion/>}/>
      <Route path="/registrarse" element={<Registrarse/>}/>
      <Route path="/recuperar-clave" element={<RecuperarContrasena/>}/>
      <Route path="/restablecer-contrasena" element={<RecuperarContrasena/>}/>
      <Route path="/*" element={<>
        <header className="bg-white border-b border-slate-200 sticky top-0 z-40"><nav className="max-w-6xl mx-auto px-5 flex flex-wrap items-center gap-2">
          <NavLink to="/empleos" className={claseEnlace}><Briefcase size={18} className="text-slate-400"/>Buscar empleos</NavLink>
          <NavLink to="/recomendaciones" onClick={(e) => navegarProtegido(e, 'Mis recomendaciones')} className={claseEnlace}><Target size={18} className="text-slate-400"/>Mis recomendaciones</NavLink>
          <MenuPostulaciones key={usuarioId || "anonimo"} usuarioId={usuarioId} proteger={navegarProtegido}/>
          <NavLink to="/cvs" onClick={(e) => navegarProtegido(e, 'Mis CV')} className={claseEnlace}><FileText size={18}/>Mis CV</NavLink>
          {usuarioId
            ? <div className="ml-auto flex items-center gap-1"><Notificaciones key={usuarioId}/><MenuUsuario salir={salir}/></div>
            : verificandoSesion ? <span role="status" className="ml-auto px-4 py-3 text-xs text-slate-500">Verificando sesión…</span> : <button type="button" onClick={() => pedirLogin()} className={`${enlaceBase} ml-auto border-transparent text-slate-600 hover:text-primary-700`}><LogIn size={19}/>Iniciar sesión</button>}
        </nav></header>
        <DisponibilidadServicios/>
        {usuarioId && <ActividadPostulacionesIA key={usuarioId}/> }
        <main className={usuarioId ? "contenido-con-agente" : undefined}><Suspense fallback={<CargaPagina/>}><Routes>
          <Route path="empleos" element={<Empleos onSolicitarLogin={pedirLogin}/>}/>
          <Route path="recomendaciones" element={acceso(<Recomendaciones usuarioId={usuarioId} onSolicitarLogin={pedirLogin}/>)}/>
          <Route path="chatbot" element={<Navigate to="/empleos" replace/>}/>
          <Route path="cvs" element={acceso(<Cvs/>)}/>
          <Route path="postulaciones/configuracion" element={acceso(<Navigate to="/postulaciones/pendientes?configuracion=1" replace/>)}/>
          <Route path="postulaciones/:seccion" element={acceso(<Postulaciones/>)}/>
          <Route path="postulaciones" element={<Navigate to="/postulaciones/pendientes" replace/>}/>
          <Route path="perfil/datos" element={acceso(<FormDatosPersonales actualizar/>)}/>
          <Route path="perfil/laboral" element={acceso(<PerfilLaboral/>)}/>
          <Route path="perfil/seguridad" element={acceso(<CambiarContrasena/>)}/>
          <Route path="" element={<Navigate to="/empleos" replace/>}/>
          <Route path="*" element={<Navigate to="/empleos" replace/>}/>
        </Routes></Suspense></main>
        {usuarioId && chatMontado && <aside aria-hidden={!chatVisible} inert={!chatVisible} className={`fixed inset-y-0 right-0 z-50 w-full border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 sm:w-[min(520px,100vw)] ${chatVisible ? 'translate-x-0' : 'translate-x-full'}`}><Suspense fallback={<CargaPagina chat/>}><Chatbot visible={chatVisible} onCerrar={() => setChatAbierto(false)} peticion={chatPeticion}/></Suspense></aside>}
      </>}/>
    </Routes></Suspense>
    <AvisosGlobales/>
    <ModalAutenticacion abierto={modal.abierto && !pantallaAutenticacion && !usuarioId} motivo={modal.motivo} onCerrar={cerrarModal} onExito={cerrarModal}/>
  </>;
}
