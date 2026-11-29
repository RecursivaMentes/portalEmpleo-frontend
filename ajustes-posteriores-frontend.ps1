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


$old = @'
[['todas','Todas'],['sinLeer','Sin leer'],['accion','Requieren acción']]
'@
$new = @'
[['todas','Todas'],['sinLeer','No leídas']]
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
lista.filter(n => filtro === 'todas' || (filtro === 'sinLeer' ? !n.leido : acciones.has(n.evento) && n.vigencia === 'Vigente'))
'@
$new = @'
lista.filter(n => filtro === 'todas' || !n.leido)
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
preparacionActiva, verSeguimientoIA
'@
$new = @'
preparacionActiva, verSeguimientoIA, obtenerPreparacion, avisar
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  async function marcarLeidas(notificacion = null, destino = null, seguimiento = null) {
'@
$new = @'
  async function abrirReferencia(n) {
    if (accionRef.current) return;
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
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
onClick={() => marcarLeidas(n, acceso[1], acceso[2])}
'@
$new = @'
onClick={() => abrirReferencia(n)}
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
{acceso && <button
'@
$new = @'
{(acceso || grupos[n.evento]) && <button
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
{acceso[0]} <ArrowRight
'@
$new = @'
{acceso?.[0] || "Consultar detalle"} <ArrowRight
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  const panelId = useId();
'@
$new = @'
  const panelId = useId();
  const vistosRef = useRef(null);
  const mostrarNuevas = useCallback((datos) => {
    const anteriores = vistosRef.current;
    vistosRef.current = new Set(datos.map(n => n.id));
    if (!anteriores) return;
    const nuevas = datos.filter(n => !n.leido && !anteriores.has(n.id) && n.evento !== 'N01');
    if (!nuevas.length) return;
    const n = nuevas[0];
    const tipo = ['N03','N04','N14'].includes(n.evento) ? 'advertencia' : n.evento === 'N05' ? 'error' : ['N02','N12','N13'].includes(n.evento) ? 'ia' : ['N07','N08'].includes(n.evento) ? 'exito' : 'info';
    window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: nuevas.length > 1 ? `${nuevas.length} nuevas notificaciones. ${n.mensaje}` : n.mensaje, tipo, titulo: 'Nueva notificación', duracion: 5000, abrirNotificaciones: true } }));
  }, []);
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
        const originales = await obtenerNotificaciones(false, controlador.signal);
'@
$new = @'
        const originales = await obtenerNotificaciones(false, controlador.signal);
        if (!controlador.signal.aborted) mostrarNuevas(originales);
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
        const cantidad = await contarNotificacionesNoLeidas(controlador.signal);
        if (controlador.signal.aborted) return;
        setNoLeidas(cantidad);
'@
$new = @'
        const datos = await obtenerNotificaciones(false, controlador.signal);
        if (controlador.signal.aborted) return;
        mostrarNuevas(datos);
        setNoLeidas(datos.filter(n => !n.leido).length);
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
obtenerNotificaciones, contarNotificacionesNoLeidas,
'@
$new = @'
obtenerNotificaciones,
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  function alternarMenu() {
'@
$new = @'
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
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  }, []);

  useEffect(() => {
    montadoRef.current = true;
'@
$new = @'
  }, [mostrarNuevas]);

  useEffect(() => {
    montadoRef.current = true;
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
restante.current = criterio.duracion;
'@
$new = @'
restante.current = aviso.duracion || criterio.duracion;
'@
Patch-Text 'src/components/Avisos.jsx' $old $new 1

$old = @'
[criterio.duracion, iniciar]
'@
$new = @'
[aviso.duracion, criterio.duracion, iniciar]
'@
Patch-Text 'src/components/Avisos.jsx' $old $new 1

$old = @'
const aviso = { id: ++proximo.current, mensaje, tipo };
'@
$new = @'
const aviso = { id: ++proximo.current, mensaje, tipo, titulo: evento.detail?.titulo, duracion: evento.detail?.duracion, abrirNotificaciones: evento.detail?.abrirNotificaciones };
'@
Patch-Text 'src/components/Avisos.jsx' $old $new 1

$old = @'
<p className="min-w-0 flex-1 break-words font-medium">{aviso.mensaje}</p>
'@
$new = @'
<div className="min-w-0 flex-1 break-words font-medium">{aviso.titulo && <p className="font-bold">{aviso.titulo}</p>}<p>{aviso.mensaje}</p>{aviso.abrirNotificaciones && <button type="button" className="mt-2 text-primary-700 font-semibold underline cursor-pointer" onClick={() => { window.dispatchEvent(new Event('recursiva:abrir-notificaciones')); onCerrar(aviso.id); }}>Ver notificaciones</button>}</div>
'@
Patch-Text 'src/components/Avisos.jsx' $old $new 1

$old = @'
import ActividadPostulacionesIA from './components/ActividadPostulacionesIA';
'@
$new = @'
import ActividadPostulacionesIA from './components/ActividadPostulacionesIA';
import { preparaciones } from './services/postulacionesService';
'@
Patch-Text 'src/App.jsx' $old $new 1

$old = @'
function MenuPostulaciones({ proteger }) {
'@
$new = @'
function MenuPostulaciones({ proteger, usuarioId }) {
  const [cantidad, setCantidad] = useState(0);
  useEffect(() => {
    if (!usuarioId) return;
    let activo = true, ocupado = false;
    const consultar = async () => {
      if (!activo || ocupado || document.visibilityState === 'hidden') return;
      ocupado = true;
      try { const datos = await preparaciones(); if (activo) setCantidad(new Set(datos.filter(x => ['PendienteAprobacion','PendienteAprobacionCv'].includes(x.estado)).map(x => x.id)).size); }
      catch { /* Conservar la última cantidad confirmada. */ } finally { ocupado = false; }
    };
    const inicio = window.setTimeout(consultar, 0);
    const reloj = window.setInterval(consultar, 30000);
    window.addEventListener('recursiva:ofertas-actualizadas', consultar);
    window.addEventListener('focus', consultar);
    return () => { activo = false; clearTimeout(inicio); clearInterval(reloj); window.removeEventListener('recursiva:ofertas-actualizadas', consultar); window.removeEventListener('focus', consultar); };
  }, [usuarioId]);
  const contador = usuarioId && cantidad > 0 ? <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">{cantidad}</span> : null;
'@
Patch-Text 'src/App.jsx' $old $new 1

$old = @'
Postulaciones<ChevronDown size={14}/>
'@
$new = @'
Postulaciones{contador}<ChevronDown size={14}/>
'@
Patch-Text 'src/App.jsx' $old $new 1

$old = @'
className="block px-4 py-2 text-sm text-slate-700 hover:bg-primary-50">{texto}</NavLink>)}
'@
$new = @'
className="block px-4 py-2 text-sm text-slate-700 hover:bg-primary-50">{texto}{ruta.endsWith("/aprobaciones") && contador}</NavLink>)}
'@
Patch-Text 'src/App.jsx' $old $new 1

$old = @'
<MenuPostulaciones proteger={navegarProtegido}/>
'@
$new = @'
<MenuPostulaciones key={usuarioId || "anonimo"} usuarioId={usuarioId} proteger={navegarProtegido}/>
'@
Patch-Text 'src/App.jsx' $old $new 1

$old = @'
{titulos[pestaña]}</h2>
'@
$new = @'
{titulos[pestaña]}{pestaña === "aprobaciones" && !cargando && !error && filtradas.length > 0 && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-sm text-violet-700">{filtradas.length}</span>}</h2>
'@
Patch-Text 'src/pages/Postulaciones.jsx' $old $new 1

Write-Targets
