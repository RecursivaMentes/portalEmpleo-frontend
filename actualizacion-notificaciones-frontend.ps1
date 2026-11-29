# Ejecutar desde la raiz del repositorio indicado. No realiza commits ni push.
$ErrorActionPreference = 'Stop'
$branch = [string](git branch --show-current)
if ($LASTEXITCODE -ne 0 -or $branch -ne 'beizo-frontend') { throw 'La rama activa debe ser beizo-frontend.' }
$remote = [string](git remote get-url origin)
if ($LASTEXITCODE -ne 0 -or $remote -notmatch 'portalEmpleo-frontend(?:\.git)?/?$') { throw 'Repositorio incorrecto.' }
if (!(Test-Path -LiteralPath 'src' -PathType Container)) { throw 'Ejecutar desde la raiz del repositorio.' }
$original = @{}
$pendientes = @{}
$codificacion = New-Object System.Text.UTF8Encoding($false)
$codificacionBom = New-Object System.Text.UTF8Encoding($true)
function Get-Target([string]$path) {
    if ($pendientes.ContainsKey($path)) { return [string]$pendientes[$path] }
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "No existe $path" }
    $absolute = (Resolve-Path -LiteralPath $path).Path
    $bytes = [IO.File]::ReadAllBytes($absolute)
    $texto = [IO.File]::ReadAllText($absolute)
    $original[$path] = @{ Bytes = $bytes; CRLF = $texto.Contains("`r`n"); BOM = ($bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191) }
    $pendientes[$path] = $texto.Replace("`r`n", "`n").Replace("`r", "`n")
    return [string]$pendientes[$path]
}
function Patch-Text([string]$path, [string]$old, [string]$new, [int]$expected = 1) {
    $texto = Get-Target $path
    $old = $old.Replace("`r`n", "`n")
    $new = $new.Replace("`r`n", "`n")
    $pos = 0; $count = 0
    while (($index = $texto.IndexOf($old, $pos, [StringComparison]::Ordinal)) -ge 0) { $count++; $pos = $index + $old.Length }
    if ($count -ne $expected) { throw "Cambio no aplicado: $path. Se esperaban $expected coincidencias, se encontraron $count. No se escribio ningun archivo. Revisar la version local. Ancla: $($old.Substring(0, [Math]::Min(150, $old.Length)))" }
    $pendientes[$path] = $texto.Replace($old, $new)
}
function Replace-Target([string]$path, [string]$new) {
    $null = Get-Target $path
    $pendientes[$path] = $new.Replace("`r`n", "`n") + "`n"
}
function New-Target([string]$path, [string]$new) {
    if ((Test-Path -LiteralPath $path) -or $pendientes.ContainsKey($path)) { throw "Ya existe $path. No se sobrescribe." }
    $pendientes[$path] = $new.Replace("`r`n", "`n") + "`n"
}
function Write-Targets {
    $escritos = New-Object 'System.Collections.Generic.List[string]'
    try {
        foreach ($path in ($pendientes.Keys | Sort-Object)) {
            $absolute = Join-Path (Get-Location).Path $path
            $dir = Split-Path -Parent $absolute
            if (!(Test-Path -LiteralPath $dir)) { $null = New-Item -ItemType Directory -Path $dir -Force }
            $escritos.Add($path)
            $texto = [string]$pendientes[$path]
            $encoding = $codificacion
            if ($original.ContainsKey($path)) {
                if ($original[$path].CRLF) { $texto = $texto.Replace("`n", "`r`n") }
                if ($original[$path].BOM) { $encoding = $codificacionBom }
            }
            [IO.File]::WriteAllText($absolute, $texto, $encoding)
        }
    } catch {
        foreach ($path in $escritos) {
            $absolute = Join-Path (Get-Location).Path $path
            if ($original.ContainsKey($path)) { [IO.File]::WriteAllBytes($absolute, $original[$path].Bytes) }
            elseif (Test-Path -LiteralPath $absolute) { Remove-Item -LiteralPath $absolute -Force }
        }
        throw
    }
    Write-Host 'Archivos modificados o agregados:' -ForegroundColor Green
    foreach ($path in ($pendientes.Keys | Sort-Object)) { Write-Host "  $path" }
    git diff --stat
    git status --short
    Write-Host 'No se realizo commit ni push. Revisar y validar antes de subir.' -ForegroundColor Cyan
}

if (!( (Get-Target 'src/components/Notificaciones.jsx').Contains('const tonosEvento =') )) {

$new = @'
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, Sparkles, MinusCircle, X } from 'lucide-react';

const criterios = {
  exito: { duracion: 3000, icono: CheckCircle2, borde: 'border-emerald-200', color: 'text-emerald-600' },
  info: { duracion: 4000, icono: Info, borde: 'border-sky-200', color: 'text-sky-700' },
  advertencia: { duracion: 7000, icono: AlertTriangle, borde: 'border-amber-300', color: 'text-amber-700' },
  error: { duracion: 8000, icono: AlertCircle, borde: 'border-red-300', color: 'text-red-600' },
  ia: { duracion: 5000, icono: Sparkles, borde: 'border-violet-200', color: 'text-violet-700' },
  neutro: { duracion: 3000, icono: MinusCircle, borde: 'border-slate-300', color: 'text-slate-600' },
};

function AvisoIndividual({ aviso, onCerrar }) {
  const criterio = criterios[aviso.tipo];
  const Icono = criterio.icono;
  const temporizador = useRef(null);
  const restante = useRef(criterio.duracion);
  const inicio = useRef(0);
  const pausas = useRef(new Set());
  const iniciar = useCallback(() => {
    if (pausas.current.size || temporizador.current !== null) return;
    inicio.current = performance.now();
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      onCerrar(aviso.id);
    }, Math.max(0, restante.current));
  }, [aviso.id, onCerrar]);
  useEffect(() => {
    restante.current = criterio.duracion;
    iniciar();
    return () => { window.clearTimeout(temporizador.current); temporizador.current = null; };
  }, [criterio.duracion, iniciar]);
  function pausar(motivo) {
    pausas.current.add(motivo);
    if (temporizador.current !== null) {
      window.clearTimeout(temporizador.current);
      temporizador.current = null;
      restante.current = Math.max(0, restante.current - (performance.now() - inicio.current));
    }
  }
  function reanudar(motivo) {
    pausas.current.delete(motivo);
    iniciar();
  }
  return <div role={['error', 'advertencia'].includes(aviso.tipo) ? 'alert' : 'status'}
    onMouseEnter={() => pausar('cursor')} onMouseLeave={() => reanudar('cursor')}
    onFocusCapture={() => pausar('foco')} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) reanudar('foco'); }}
    className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 text-sm text-slate-800 shadow-lg ${criterio.borde}`}>
    <Icono size={20} className={`mt-0.5 shrink-0 ${criterio.color}`}/>
    <p className="min-w-0 flex-1 break-words font-medium">{aviso.mensaje}</p>
    <button type="button" aria-label="Cerrar aviso" className="cursor-pointer rounded text-slate-500 hover:text-slate-800 focus-visible:outline-primary-500" onClick={() => onCerrar(aviso.id)}><X size={18}/></button>
  </div>;
}

export default function AvisosGlobales() {
  const [avisos, setAvisos] = useState([]);
  const proximo = useRef(0);
  const cerrar = useCallback(id => setAvisos(actual => actual.filter(a => a.id !== id)), []);
  useEffect(() => {
    function mostrar(evento) {
      const mensaje = evento.detail?.mensaje;
      if (typeof mensaje !== 'string' || !mensaje.trim()) return;
      const tipo = Object.hasOwn(criterios, evento.detail?.tipo) ? evento.detail.tipo : 'info';
      const aviso = { id: ++proximo.current, mensaje, tipo };
      setAvisos(actual => actual.some(a => a.mensaje === mensaje && a.tipo === tipo) ? actual : [...actual, aviso]);
    }
    window.addEventListener('recursiva:aviso', mostrar);
    return () => window.removeEventListener('recursiva:aviso', mostrar);
  }, []);
  if (!avisos.length) return null;
  return <div aria-label="Avisos" className="pointer-events-none fixed right-3 top-20 z-[200] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2 sm:right-5">
    {avisos.slice(0, 3).map(aviso => <AvisoIndividual key={aviso.id} aviso={aviso} onCerrar={cerrar}/>)}
  </div>;
}
'@
Replace-Target 'src/components/Avisos.jsx' $new

$old = @'
    window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'Iniciaste sesión correctamente.' } }));
'@
$new = ''
Patch-Text 'src/services/usuariosService.js' $old $new 1

$old = @'
    window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'Cerraste sesión correctamente.' } }));
'@
$new = ''
Patch-Text 'src/services/usuariosService.js' $old $new 1

$old = @'
        setExito('Datos personales actualizados correctamente.');
'@
$new = @'
        window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'Datos personales actualizados correctamente.', tipo: 'exito' } }));
'@
Patch-Text 'src/components/FormDatosPersonales.jsx' $old $new 1

$old = @'
{exito && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{exito}</p>}
'@
$new = @'
{exito && <p role="status" className={`rounded-xl border p-3 text-sm ${token ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-sky-200 bg-sky-50 text-sky-800'}`}>{exito}</p>}
'@
Patch-Text 'src/pages/RecuperarContrasena.jsx' $old $new 1

$old = @'
avisar('La oferta vuelve a estar disponible para el agente.');
'@
$new = @'
avisar('La oferta vuelve a interesarte.', 'info');
'@
Patch-Text 'src/components/AccionesPostulacion.jsx' $old $new 1

$old = @'
avisar('El agente ya no seleccionará esta oferta automáticamente.');
'@
$new = @'
avisar('Oferta marcada como «No me interesa».', 'info');
'@
Patch-Text 'src/components/AccionesPostulacion.jsx' $old $new 1

$old = @'
setTrabajo(resultado); avisar('Revisá los cambios del CV antes de continuar.'); break;
'@
$new = @'
setTrabajo(resultado); break;
'@
Patch-Text 'src/components/AccionesPostulacion.jsx' $old $new 1

$old = @'
setTrabajo(resultado); avisar('La propuesta está lista para tu aprobación.'); break;
'@
$new = @'
setTrabajo(resultado); break;
'@
Patch-Text 'src/components/AccionesPostulacion.jsx' $old $new 1

$old = @'
case 'Cancelada': avisar('La preparación fue cancelada.'); break;
'@
$new = @'
case 'Cancelada': avisar('La preparación fue cancelada.', 'neutro'); break;
'@
Patch-Text 'src/components/AccionesPostulacion.jsx' $old $new 1

$old = @'
if (resultado?.id) { setTrabajo(resultado); avisar('La IA está preparando la postulación.'); }
'@
$new = @'
if (resultado?.id) { setTrabajo(resultado); }
'@
Patch-Text 'src/components/AccionesPostulacion.jsx' $old $new 1

$old = @'
avisar('La oferta vuelve a estar disponible para el agente.');
'@
$new = @'
avisar('La oferta vuelve a interesarte.', 'info');
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
if (!oferta) { avisar('La oferta ya no está en pendientes.', 'error'); await cargar(true); return; }
'@
$new = @'
if (!oferta) { await cargar(true); avisar('La oferta ya no está en tus pendientes. El listado se actualizó.', 'advertencia'); return; }
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
avisar('La IA está trabajando en esta oferta o tiene una propuesta pendiente de revisión. Cancelá la preparación antes de quitarla.', 'error');
'@
$new = @'
avisar('La IA está trabajando en esta oferta o tiene una propuesta pendiente de revisión. Cancelá la preparación antes de quitarla.', 'advertencia');
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
avisar('Oferta eliminada de pendientes.');
'@
$new = @'
avisar('Oferta eliminada de pendientes.', 'neutro');
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
  const [guardandoOrden, setGuardandoOrden] = useState(false);
'@
$new = @'
  const [guardandoOrden, setGuardandoOrden] = useState(false);
  const [ordenGuardado, setOrdenGuardado] = useState(false);
  useEffect(() => {
    if (!ordenGuardado) return;
    const timer = window.setTimeout(() => setOrdenGuardado(false), 3000);
    return () => window.clearTimeout(timer);
  }, [ordenGuardado]);
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
    setGuardandoOrden(true);
'@
$new = @'
    setOrdenGuardado(false); setGuardandoOrden(true);
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
      avisar('Orden manual guardado.');
'@
$new = @'
      setOrdenGuardado(true);
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
{guardandoOrden && 'Guardando...'}</p>}
'@
$new = @'
<span role="status">{guardandoOrden ? 'Guardando...' : ordenGuardado ? 'Orden guardado.' : ''}</span></p>}
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
async function operar(accion, mensaje, confirmar = false)
'@
$new = @'
async function operar(accion, mensaje, confirmar = false, tipoAviso = 'exito')
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
setConfirmacion({ accion, mensaje });
'@
$new = @'
setConfirmacion({ accion, mensaje, tipoAviso });
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
if (mensaje) avisar(mensaje);
'@
$new = @'
if (mensaje) avisar(mensaje, tipoAviso);
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
operar(pendiente.accion, pendiente.mensaje);
'@
$new = @'
operar(pendiente.accion, pendiente.mensaje, false, pendiente.tipoAviso);
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
'Cambios descartados.')
'@
$new = @'
'Cambios descartados.', false, 'neutro')
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
'Cambios propuestos para revisión.')
'@
$new = @'
'Cambios propuestos para revisión.', false, 'info')
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
'Se solicitaron los cambios a la IA.')
'@
$new = @'
'Se solicitaron los cambios a la IA.', false, 'ia')
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
      avisar('Evaluación adelantada solicitada.');
'@
$new = ''
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
avisar(resultado?.estado === 'CancelacionSolicitada' ? 'Se solicitó detener la preparación.' : 'Preparación cancelada.');
'@
$new = @'
avisar(resultado?.estado === 'CancelacionSolicitada' ? 'Se solicitó detener la preparación.' : 'Preparación cancelada.', resultado?.estado === 'CancelacionSolicitada' ? 'info' : 'neutro');
'@
Patch-Text 'src/components/CancelarPreparacion.jsx' $old $new 1

$old = @'
avisar('Postulación retirada. Su historial permanece disponible.');
'@
$new = @'
avisar('Postulación retirada. Su historial permanece disponible.', 'neutro');
'@
Patch-Text 'src/components/SeguimientoRealizadas.jsx' $old $new 1

$old = @'
avisar('Postulación eliminada del historial personal.');
'@
$new = @'
avisar('Postulación eliminada del historial personal.', 'neutro');
'@
Patch-Text 'src/components/SeguimientoRealizadas.jsx' $old $new 1

$old = @'
detail: { mensaje: 'Configuración de postulaciones guardada.' }
'@
$new = @'
detail: { mensaje: 'Configuración de postulaciones guardada.', tipo: 'exito' }
'@
Patch-Text 'src/components/ConfiguracionAgenteCompacta.jsx' $old $new 1

$old = @'
  const [exito, setExito] = useState('');
'@
$new = ''
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 1

$old = @'
 setExito('');
'@
$new = ''
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 2

$old = @'
 setExito('Configuración guardada correctamente.');
'@
$new = ''
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 1

$old = @'
detail: { mensaje: 'Configuración guardada correctamente.' }
'@
$new = @'
detail: { mensaje: 'Configuración de postulaciones guardada.', tipo: 'exito' }
'@
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 1

$old = @'
        {exito && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{exito}</p>}
'@
$new = ''
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 1

$old = @'
  const [recarga, setRecarga] = useState(0);
'@
$new = @'
  const [recarga, setRecarga] = useState(0);
  const [perfilExternoModificado, setPerfilExternoModificado] = useState(false);
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
    const alResponderChat = () => {
      if (modificadoRef.current) {
        window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'El chatbot actualizó tu perfil. Guardá o descartá tus cambios para ver los datos nuevos.' } }));
        return;
      }
      setRecarga((n) => n + 1);
    };
'@
$new = @'
    const alResponderChat = (evento) => {
      if (evento.detail?.perfilLaboralModificado !== true) return;
      if (modificadoRef.current) {
        setPerfilExternoModificado(true);
        return;
      }
      setRecarga((n) => n + 1);
    };
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
      setDatos(normalizado); setOriginal(normalizado);
'@
$new = @'
      setDatos(normalizado); setOriginal(normalizado); setPerfilExternoModificado(false);
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
    if (pendiente.tipo === 'descartar') { setDatos(structuredClone(original)); setErrores({}); setError(''); }
'@
$new = @'
    if (pendiente.tipo === 'descartar') {
      setDatos(structuredClone(original)); setErrores({}); setError('');
      if (perfilExternoModificado) setRecarga((n) => n + 1);
    }
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
  function descartar() { if (modificado) { setConfirmacion({ tipo: 'descartar' }); return; } setDatos(structuredClone(original)); setErrores({}); setError(''); }
'@
$new = @'
  function descartar() {
    if (modificado) { setConfirmacion({ tipo: 'descartar' }); return; }
    setDatos(structuredClone(original)); setErrores({}); setError('');
    if (perfilExternoModificado) setRecarga((n) => n + 1);
  }
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
    if (!modificado) { setError('No hay cambios nuevos para guardar.'); return; }
'@
$new = @'
    if (!modificado) return;
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
      setDatos(actualizado); setOriginal(actualizado); setErrores({});
'@
$new = @'
      setDatos(actualizado); setOriginal(actualizado); setErrores({}); setPerfilExternoModificado(false);
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
detail: { mensaje: 'Perfil laboral guardado correctamente.' }
'@
$new = @'
detail: { mensaje: 'Perfil laboral guardado correctamente.', tipo: 'exito' }
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
        {vacioError}
'@
$new = @'
        {vacioError}
        {perfilExternoModificado && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">El chatbot actualizó tu perfil mientras tenías cambios sin guardar. Tus cambios se conservaron. Si guardás, podrías sobrescribir los datos nuevos; descartá tus cambios si querés cargar la versión actualizada.</div>}
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
disabled={!modificado || guardando} onClick={descartar}
'@
$new = @'
disabled={(!modificado && !perfilExternoModificado) || guardando} onClick={descartar}
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
type="submit" disabled={guardando || cargando} className={botonPrincipal}
'@
$new = @'
type="submit" disabled={!modificado || guardando || cargando} className={botonPrincipal}
'@
Patch-Text 'src/pages/PerfilLaboral.jsx' $old $new 1

$old = @'
window.dispatchEvent(new Event('chat-respondio'));
'@
$new = @'
window.dispatchEvent(new CustomEvent('chat-respondio', { detail: { perfilLaboralModificado: resultado.perfilLaboralModificado === true } }));
'@
Patch-Text 'src/pages/Chatbot.jsx' $old $new 1

$old = @'
  const [notificacion, setNotificacion] = useState(null);
'@
$new = @'
  const [errorFormulario, setErrorFormulario] = useState("");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
  const temporizadorNotificacion = useRef(null);
'@
$new = ''
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
  useEffect(() => {
    return () => {
      if (temporizadorNotificacion.current) {
        clearTimeout(temporizadorNotificacion.current);
      }
    };
  }, []);
'@
$new = ''
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
  const mostrarNotificacion = (mensaje, tipo = "error") => {
    if (temporizadorNotificacion.current) {
      clearTimeout(temporizadorNotificacion.current);
    }

    setNotificacion({
      mensaje,
      tipo,
    });

    temporizadorNotificacion.current = setTimeout(() => {
      setNotificacion(null);
      temporizadorNotificacion.current = null;
    }, 4000);
  };
'@
$new = @'
  const mostrarNotificacion = (mensaje, tipo = "error") => {
    window.dispatchEvent(new CustomEvent('recursiva:aviso', {
      detail: { mensaje, tipo: tipo === 'success' ? 'exito' : tipo },
    }));
  };
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
  const cerrarFormulario = () => {
'@
$new = @'
  const cerrarFormulario = () => {
    setErrorFormulario("");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("Ingresá un título para el CV.");
'@
$new = @'
setErrorFormulario("Ingresá un título para el CV.");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("Completá el título y seleccioná un archivo.");
'@
$new = @'
setErrorFormulario("Completá el título y seleccioná un archivo.");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("Solo podés subir archivos PDF o Word (.docx).");
'@
$new = @'
setErrorFormulario("Solo podés subir archivos PDF o Word (.docx).");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("El archivo está vacío. Seleccioná otro.");
'@
$new = @'
setErrorFormulario("El archivo está vacío. Seleccioná otro.");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("El archivo no puede superar los 5 MB.");
'@
$new = @'
setErrorFormulario("El archivo no puede superar los 5 MB.");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
      setMensaje(
        cvEditando
          ? "El currículum se actualizó correctamente."
          : "El currículum se creó correctamente."
      );
'@
$new = @'
      mostrarNotificacion(
        cvEditando
          ? "El currículum se actualizó correctamente."
          : "El currículum se creó correctamente.",
        'exito'
      );
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
setMensaje("El currículum se eliminó correctamente.");
'@
$new = @'
mostrarNotificacion("El currículum se eliminó correctamente.", "neutro");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
      setMensaje("¡Tu CV se generó correctamente con IA!");
'@
$new = ''
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("Este CV se modifico desde que lo abriste. Tus cambios siguen en el formulario; revisa la version actual antes de intentar guardar otra vez.");
'@
$new = @'
mostrarNotificacion("El CV fue modificado desde que comenzaste a editarlo. Tus cambios se conservaron. Revisá la versión actual antes de guardar nuevamente.", "advertencia");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
mostrarNotificacion("Este CV cambio desde que se cargo el listado. Se actualizaron sus datos; revisalos antes de volver a eliminarlo.");
'@
$new = @'
mostrarNotificacion("El CV fue modificado antes de confirmar su eliminación. Revisá la versión actualizada antes de volver a eliminarlo.", "advertencia");
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
      <div
        className={`mx-auto w-full px-4 pt-4 sm:px-6 ${
'@
$new = @'
      <div
        onChangeCapture={() => { if (errorFormulario) setErrorFormulario(""); }}
        className={`mx-auto w-full px-4 pt-4 sm:px-6 ${
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
        {vista === "listado" && (
'@
$new = @'
        {vista !== "listado" && errorFormulario && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorFormulario}</p>}
        {vista === "listado" && (
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
      {notificacion && (
        <div
          role="alert"
          className={`fixed top-6 right-6 z-[60] flex items-start gap-3
            max-w-md w-[calc(100%-3rem)] rounded-xl border p-4 shadow-xl
            ${
              notificacion.tipo === "success"
                ? "bg-green-50 border-green-200 text-green-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
        >
          <div className="flex-1 text-sm font-medium">
            {notificacion.mensaje}
          </div>

          <button
            type="button"
            onClick={() => setNotificacion(null)}
            className="shrink-0 hover:opacity-70 cursor-pointer"
            aria-label="Cerrar notificación"
          >
            <X size={18} />
          </button>
        </div>
      )}
'@
$new = ''
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$textoCv = Get-Target 'src/pages/Cvs.jsx'
if ($textoCv -notmatch '\buseRef\s*\(') { Patch-Text 'src/pages/Cvs.jsx' 'useEffect, useState, useRef' 'useEffect, useState' }
$old = @'
function formatearFecha(fecha) {
'@
$new = @'
// El icono representa la categoría; el tono, el resultado del evento.
const tonosEvento = {
  N01: 'bg-emerald-100 text-emerald-700', N07: 'bg-emerald-100 text-emerald-700', N08: 'bg-emerald-100 text-emerald-700',
  N02: 'bg-violet-100 text-violet-700', N12: 'bg-violet-100 text-violet-700', N13: 'bg-violet-100 text-violet-700',
  N03: 'bg-amber-100 text-amber-800', N04: 'bg-amber-100 text-amber-800', N05: 'bg-red-100 text-red-700',
  N06: 'bg-sky-100 text-sky-700', N10: 'bg-sky-100 text-sky-700', N11: 'bg-sky-100 text-sky-700', N09: 'bg-slate-100 text-slate-600',
};
const categoriasEvento = { N11: 'Seguridad', N12: 'Currículum', N13: 'Perfil laboral' };
function formatearFecha(fecha) {
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
const tipo = Object.hasOwn(tipos, n.tipo) ? tipos[n.tipo] : tipos.Sistema;
'@
$new = @'
const categoria = Object.hasOwn(tipos, n.tipo) ? tipos[n.tipo] : tipos.Sistema;
            const tipo = { ...categoria, nombre: categoriasEvento[n.evento] || categoria.nombre,
              color: tonosEvento[n.evento] || categoria.color };
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$textoNotificaciones = Get-Target 'src/components/Notificaciones.jsx'
if ($textoNotificaciones.Contains("    actualizar();`n    const intervalo =")) {
    Patch-Text 'src/components/Notificaciones.jsx' "    actualizar();`n    const intervalo =" "    const inicio = window.setTimeout(actualizar, 0);`n    const intervalo ="
    if (!$textoNotificaciones.Contains('window.clearTimeout(inicio);')) { Patch-Text 'src/components/Notificaciones.jsx' 'window.clearInterval(intervalo);' "window.clearTimeout(inicio);`n      window.clearInterval(intervalo);" }
}
}

$old = @'
Prioridad calculada
'@
$new = @'
Prioridad
'@
Patch-Text 'src/components/ConfiguracionAgenteCompacta.jsx' $old $new 1

$old = @'
Orden manual (elegido por vos)
'@
$new = @'
Orden manual
'@
Patch-Text 'src/components/ConfiguracionAgenteCompacta.jsx' $old $new 1

$old = @'
Prioridad calculada
'@
$new = @'
Prioridad
'@
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 1

$old = @'
Orden manual (elegido por vos)
'@
$new = @'
Orden manual
'@
Patch-Text 'src/pages/ConfiguracionPostulaciones.jsx' $old $new 1

$old = @'
cabecera: 'from-amber-700 via-orange-700 to-rose-700', panel: 'border-amber-200 bg-amber-50 text-amber-900', punto: 'bg-amber-200', anillo: 'ring-amber-200/80'
'@
$new = @'
cabecera: 'from-violet-700 via-purple-700 to-indigo-700', panel: 'border-violet-200 bg-violet-50 text-violet-900', punto: 'bg-violet-200', anillo: 'ring-violet-200/80'
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
'bg-amber-700 hover:bg-amber-800'
'@
$new = @'
'bg-violet-700 hover:bg-violet-800'
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
}>Ver postulación <ArrowRight size={14}/></Link>}
'@
$new = @'
}>{requiereAprobacion(seguimiento) ? 'Revisar aprobación' : 'Ver postulación'} <ArrowRight size={14}/></Link>}
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
  Sparkles, MessageCircle, Info, AlertCircle, BellOff, X } from 'lucide-react';
'@
$new = @'
  Target, Sparkles, FileText, UserCircle, Shield, Clock, ArrowRight, MessageCircle, Info, AlertCircle, BellOff, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
Recomendacion: { icono: Sparkles, nombre: 'Recomendación', color: 'bg-violet-100 text-violet-700' }
'@
$new = @'
Recomendacion: { icono: Target, nombre: 'Recomendación', color: 'bg-sky-100 text-sky-700' }
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
const categoriasEvento = { N11: 'Seguridad', N12: 'Currículum', N13: 'Perfil laboral' };
'@
$new = @'
const categoriasEvento = { N11: 'Seguridad', N12: 'Currículum', N13: 'Perfil laboral', N14: 'Límite diario' };
const iconosEvento = { N02: Sparkles, N03: Sparkles, N04: FileText, N10: Target, N11: Shield, N12: FileText, N13: UserCircle, N14: Clock };
function accesoNotificacion(n) {
  const id = typeof n.referenciaId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(n.referenciaId) ? encodeURIComponent(n.referenciaId) : null;
  if (['N01', 'N02', 'N06', 'N07', 'N08', 'N09'].includes(n.evento)) return id ? ['Ver postulación', `/postulaciones/realizadas?postulacion=${id}`] : null;
  if (['N03', 'N04'].includes(n.evento)) return id ? [n.evento === 'N04' ? 'Revisar cambios del CV' : 'Revisar propuesta', `/postulaciones/aprobaciones?preparacion=${id}`] : null;
  if (n.evento === 'N05') return id ? ['Ver preparación', `/postulaciones/pendientes?seguimiento=${id}`] : null;
  if (n.evento === 'N10') return id ? ['Ver oferta', `/empleos?oferta=${id}`] : null;
  if (n.evento === 'N11') return ['Seguridad de la cuenta', '/perfil/seguridad'];
  if (n.evento === 'N12') return id ? ['Ver currículum', `/cvs?cv=${id}`] : null;
  if (n.evento === 'N13') return ['Ver perfil laboral', '/perfil/laboral'];
  if (n.evento === 'N14') return ['Ver configuración', '/postulaciones/configuracion'];
  return null;
}
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
N09: 'bg-slate-100 text-slate-600',
'@
$new = @'
N09: 'bg-slate-100 text-slate-600', N14: 'bg-amber-100 text-amber-800',
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
export default function Notificaciones() {
'@
$new = @'
export default function Notificaciones() {
  const navegar = useNavigate();
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  async function marcarLeidas(notificacion = null) {
'@
$new = @'
  async function marcarLeidas(notificacion = null, destino = null) {
    if (notificacion?.leido && destino) { cerrar(); navegar(destino); return; }
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
      setNoLeidas(prev => notificacion ? Math.max(0, prev - 1) : 0);
'@
$new = @'
      setNoLeidas(prev => notificacion ? Math.max(0, prev - 1) : 0);
      if (destino) { cerrar(); navegar(destino); }
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
            const Icono = tipo.icono;
'@
$new = @'
            const Icono = iconosEvento[n.evento] || tipo.icono;
            const acceso = accesoNotificacion(n);
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
                {formatearFecha(n.fecha) && <time dateTime={n.fecha} className="mt-2 block text-[11px] text-slate-500">{formatearFecha(n.fecha)}</time>}
'@
$new = @'
                {formatearFecha(n.fecha) && <time dateTime={n.fecha} className="mt-2 block text-[11px] text-slate-500">{formatearFecha(n.fecha)}</time>}
                {acceso && <button type="button" disabled={ocupado} onClick={() => marcarLeidas(n, acceso[1])} className="mt-2 inline-flex items-center gap-1 rounded-lg bg-primary-50 px-2 py-1 text-xs font-semibold text-primary-700 hover:bg-primary-100 disabled:opacity-50 cursor-pointer">{acceso[0]} <ArrowRight size={13}/></button>}
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
import { useEffect, useState } from "react";
'@
$new = @'
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
'@
Patch-Text 'src/pages/Empleos.jsx' $old $new 1

$old = @'
  const [empleoSeleccionado, setEmpleoSeleccionado] = useState(null);
'@
$new = @'
  const [empleoSeleccionado, setEmpleoSeleccionado] = useState(null);
  const [parametros, setParametros] = useSearchParams();
  const idOferta = parametros.get('oferta');
  const ofertaDirecta = useMemo(() => idOferta ? { empleoId: idOferta } : null, [idOferta]);
  function cerrarDetalle() {
    setEmpleoSeleccionado(null);
    if (idOferta) setParametros(actual => { const siguiente = new URLSearchParams(actual); siguiente.delete('oferta'); return siguiente; }, { replace: true });
  }
'@
Patch-Text 'src/pages/Empleos.jsx' $old $new 1

$old = @'
{empleoSeleccionado && <DetalleOferta empleo={empleoSeleccionado} onCerrar={() => setEmpleoSeleccionado(null)} onSolicitarLogin={onSolicitarLogin}/>}
'@
$new = @'
{(ofertaDirecta || empleoSeleccionado) && <DetalleOferta empleo={ofertaDirecta || empleoSeleccionado} onCerrar={cerrarDetalle} onSolicitarLogin={onSolicitarLogin}/>}
'@
Patch-Text 'src/pages/Empleos.jsx' $old $new 1

$textoCv = Get-Target 'src/pages/Cvs.jsx'
if ($textoCv.Contains('import { useEffect, useState, useRef } from "react";')) { Patch-Text 'src/pages/Cvs.jsx' 'import { useEffect, useState, useRef } from "react";' "import { useEffect, useState, useRef } from `"react`";`nimport { useSearchParams } from `"react-router-dom`";" }
elseif ($textoCv.Contains('import { useEffect, useState } from "react";')) { Patch-Text 'src/pages/Cvs.jsx' 'import { useEffect, useState } from "react";' "import { useEffect, useState } from `"react`";`nimport { useSearchParams } from `"react-router-dom`";" }
else { throw 'No se reconoce la importacion de Cvs.jsx.' }

$old = @'
export default function Cvs() {
'@
$new = @'
export default function Cvs() {
  const [parametros, setParametros] = useSearchParams();
  const cvSolicitado = parametros.get('cv');
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
  const [cargandoVistaPrevia, setCargandoVistaPrevia] = useState(false);
'@
$new = @'
  const [cargandoVistaPrevia, setCargandoVistaPrevia] = useState(false);
  useEffect(() => {
    if (!cvSolicitado || cargando || error) return;
    let activo = true;
    const cv = cvs.find(item => item.id === cvSolicitado);
    const limpiar = () => setParametros(actual => { const siguiente = new URLSearchParams(actual); siguiente.delete('cv'); return siguiente; }, { replace: true });
    Promise.resolve().then(async () => {
      if (!activo) return;
      if (!cv) {
        window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'El currículum ya no está disponible.', tipo: 'info' } }));
        limpiar(); return;
      }
      setVista('listado'); setCargandoVistaPrevia(true);
      try {
        const url = await obtenerVistaPreviaCv(cv.id);
        if (!activo) { URL.revokeObjectURL(url); return; }
        setVistaPrevia({ titulo: cv.titulo, url });
      } catch {
        if (activo) window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'No se pudo abrir el currículum.', tipo: 'error' } }));
      } finally {
        if (activo) { setCargandoVistaPrevia(false); limpiar(); }
      }
    });
    return () => { activo = false; };
  }, [cvSolicitado, cargando, error, cvs, setParametros]);
'@
Patch-Text 'src/pages/Cvs.jsx' $old $new 1

$old = @'
  const idSolicitado = parametros.get('preparacion') || parametros.get('postulacion');
'@
$new = @'
  const idSolicitado = parametros.get('preparacion') || parametros.get('postulacion');
  const seguimientoSolicitado = parametros.get('seguimiento');
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1


$old = @'
      {detalle && <DetalleOferta empleo={detalle} mostrarAcciones={pestaña === 'pendientes'} onCerrar={() => setDetalle(null)}/>}
'@
$new = @'
      {idSolicitado && !cargando && !error && ['aprobaciones', 'realizadas'].includes(pestaña) && !filtradas.some(item => item.id === idSolicitado) && <div role="status" className="mx-auto mb-4 max-w-4xl rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">El elemento ya no está disponible en esta sección. Puede haber cambiado de estado. <button type="button" className="ml-2 font-semibold underline cursor-pointer" onClick={() => setParametros(actual => { const siguiente = new URLSearchParams(actual); siguiente.delete('preparacion'); siguiente.delete('postulacion'); return siguiente; }, { replace: true })}>Cerrar aviso</button></div>}
      {seguimientoSolicitado && <DetallePreparacionNotificada key={seguimientoSolicitado} id={seguimientoSolicitado} cerrar={() => setParametros(actual => { const siguiente = new URLSearchParams(actual); siguiente.delete('seguimiento'); return siguiente; }, { replace: true })}/>}
      {detalle && <DetalleOferta empleo={detalle} mostrarAcciones={pestaña === 'pendientes'} onCerrar={() => setDetalle(null)}/>}
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

$old = @'
function Esqueleto() {
'@
$new = @'
function DetallePreparacionNotificada({ id, cerrar }) {
  const [preparacion, setPreparacion] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let activo = true;
    obtenerPreparacion(id).then(p => {
      if (!activo) return;
      if (p) setPreparacion(p); else setError('La preparación ya no está disponible.');
    }).catch(() => { if (activo) setError('No se pudo consultar la preparación. Puede que ya no esté disponible.'); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [id]);
  const [verOferta, setVerOferta] = useState(false);
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={e => { if (e.target === e.currentTarget) cerrar(); }}>
    <section role="dialog" aria-modal="true" aria-label="Detalle de la preparación" className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-5 shadow-xl">
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Detalle de la preparación</h2><button type="button" aria-label="Cerrar" onClick={cerrar} className="cursor-pointer rounded-lg p-2 hover:bg-slate-100"><X size={20}/></button></div>
      {cargando ? <Esqueleto/> : error ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p> : preparacion && <div className="space-y-3 text-sm text-slate-700">
        <p>Estado: <strong>{descripcionEstado(preparacion.estado)}</strong></p>
        <p>Actualizada: {fecha(preparacion.fechaActualizacion)}</p>
        {preparacion.estado === 'Fallida' && <p className="rounded-lg bg-red-50 p-3 text-red-700">No se pudo completar esta preparación.</p>}
        {preparacion.empleoId && <button type="button" onClick={() => setVerOferta(true)} className={btn}>Ver oferta</button>}
      </div>}
    </section>
    {verOferta && preparacion?.empleoId && <DetalleOferta empleo={{ empleoId: preparacion.empleoId }} mostrarAcciones={false} onCerrar={() => setVerOferta(false)}/>}
  </div>;
}
function Esqueleto() {
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

Write-Targets
