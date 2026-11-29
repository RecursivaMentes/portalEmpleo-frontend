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

if (!(Get-Target 'src/components/Notificaciones.jsx').Contains('function accesoNotificacion(n)')) { throw 'Aplicá primero actualizacion-notificaciones-frontend.ps1.' }

$old = @'
import { useNavigate } from 'react-router-dom';
'@
$new = @'
import { useNavigate } from 'react-router-dom';
import { misPostulaciones, preparaciones, preparacionActiva, verSeguimientoIA } from '../services/postulacionesService';
import { obtenerEmpleos } from '../services/empleosService';
import { obtenerCvs } from '../services/cvsService';
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
function accesoNotificacion(n) {
'@
$new = @'
const acciones = new Set(['N03', 'N04']);
const estadosPost = { N06: 'EnRevision', N07: 'Entrevista', N08: 'Aceptada', N09: 'Rechazada' };
const grupos = { N01: 'post', N02: 'post', N06: 'post', N07: 'post', N08: 'post', N09: 'post', N03: 'prep', N04: 'prep', N05: 'prep', N10: 'oferta', N12: 'cv', N14: 'cupo' };
async function consultarVigencia(lista, signal) {
  const consultas = { post: () => misPostulaciones(signal), prep: () => preparaciones(signal), oferta: () => obtenerEmpleos(), cv: () => obtenerCvs(), cupo: () => preparacionActiva(signal) };
  const claves = [...new Set(lista.map(n => grupos[n.evento]).filter(Boolean))];
  const respuestas = Object.fromEntries(await Promise.all(claves.map(async clave => {
    try { return [clave, await consultas[clave]()]; } catch { return [clave, undefined]; }
  })));
  return lista.map(n => {
    const grupo = grupos[n.evento];
    if (!grupo) return { ...n, vigencia: 'Vigente' };
    const datos = respuestas[grupo];
    if (grupo === 'cupo') {
      const cupo = datos?.cupoDiario;
      return { ...n, vigencia: cupo ? (cupo.consumidas >= cupo.limite ? 'Vigente' : 'Resuelta') : 'Sin confirmar' };
    }
    if (!n.referenciaId || !Array.isArray(datos)) return { ...n, vigencia: 'Sin confirmar' };
    const item = datos.find(x => x.id === n.referenciaId);
    if (!item) return { ...n, vigencia: 'No disponible' };
    if (grupo === 'prep') {
      if (item.estado === 'Cancelada') return { ...n, vigencia: 'No disponible' };
      if (acciones.has(n.evento)) {
        const esperado = n.evento === 'N03' ? 'PendienteAprobacion' : 'PendienteAprobacionCv';
        if (item.estado !== esperado) return { ...n, vigencia: 'Resuelta', postulacionId: item.postulacionId || null, estadoActual: item.estado };
      }
      if (n.evento === 'N05' && datos.some(x => x.empleoId === item.empleoId && x.estado === 'Enviada' && Date.parse(x.fechaActualizacion) > Date.parse(item.fechaActualizacion))) return { ...n, vigencia: 'Superada' };
    }
    if (grupo === 'post' && estadosPost[n.evento] && item.estado !== estadosPost[n.evento]) return { ...n, vigencia: 'Superada' };
    if (grupo === 'oferta' && item.fechaCierre && Date.parse(item.fechaCierre) <= Date.now()) return { ...n, vigencia: 'No disponible' };
    return { ...n, vigencia: 'Vigente' };
  });
}
function accesoNotificacion(n) {
  if (n.vigencia === 'No disponible' || n.vigencia === 'Sin confirmar') return null;
  if (acciones.has(n.evento) && n.vigencia === 'Resuelta') {
    if (n.postulacionId) return ['Ver postulación', `/postulaciones/realizadas?postulacion=${encodeURIComponent(n.postulacionId)}`];
    return n.referenciaId ? ['Ver preparación', null, n.referenciaId] : null;
  }
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
if (n.evento === 'N05') return id ? ['Ver preparación', `/postulaciones/pendientes?seguimiento=${id}`] : null;
'@
$new = @'
if (n.evento === 'N05') return id ? ['Ver preparación', null, n.referenciaId] : null;
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  const [lista, setLista] = useState([]);
'@
$new = @'
  const [lista, setLista] = useState([]);
  const [filtro, setFiltro] = useState('todas');
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
        const datos = await obtenerNotificaciones(false, controlador.signal);
        if (controlador.signal.aborted) return;
        setLista(datos);
'@
$new = @'
        const originales = await obtenerNotificaciones(false, controlador.signal);
        const datos = await consultarVigencia(originales, controlador.signal);
        if (controlador.signal.aborted) return;
        await Promise.all(datos.filter(n => !n.leido && acciones.has(n.evento) && ['Resuelta', 'No disponible'].includes(n.vigencia)).map(async n => {
          try { await marcarNotificacionComoLeida(n.id, controlador.signal); n.leido = true; } catch { /* No cambiar el estado local si falla la escritura. */ }
        }));
        if (controlador.signal.aborted) return;
        setLista(datos);
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  async function marcarLeidas(notificacion = null, destino = null) {
    if (notificacion?.leido && destino) { cerrar(); navegar(destino); return; }
'@
$new = @'
  async function marcarLeidas(notificacion = null, destino = null, seguimiento = null) {
    if (notificacion?.leido && (destino || seguimiento)) { cerrar(); if (seguimiento) verSeguimientoIA(seguimiento); else navegar(destino); return; }
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
      if (destino) { cerrar(); navegar(destino); }
'@
$new = @'
      if (destino || seguimiento) { cerrar(); if (seguimiento) verSeguimientoIA(seguimiento); else navegar(destino); }
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
  const ocupado = procesando !== null;
'@
$new = @'
  const ocupado = procesando !== null;
  const visibles = lista.filter(n => filtro === 'todas' || (filtro === 'sinLeer' ? !n.leido : acciones.has(n.evento) && n.vigencia === 'Vigente'));
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
      </header>
'@
$new = @'
        <div className="mt-3 flex gap-1" aria-label="Filtrar notificaciones">{[['todas','Todas'],['sinLeer','Sin leer'],['accion','Requieren acción']].map(([id, texto]) => <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)} className={`rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer ${filtro === id ? 'bg-primary-100 text-primary-800' : 'text-slate-600 hover:bg-slate-100'}`}>{texto}</button>)}</div>
      </header>
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
lista.length === 0 && !error ?
'@
$new = @'
visibles.length === 0 && !error ?
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
 : lista.map(n => {
'@
$new = @'
 : visibles.map(n => {
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
No tenés notificaciones</p>
'@
$new = @'
{filtro === 'todas' ? 'No tenés notificaciones' : 'No hay notificaciones para este filtro'}</p>
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
${tipo.color}`
'@
$new = @'
${n.vigencia && n.vigencia !== 'Vigente' ? 'bg-slate-100 text-slate-500' : tipo.color}`
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
onClick={() => marcarLeidas(n, acceso[1])}
'@
$new = @'
onClick={() => marcarLeidas(n, acceso[1], acceso[2])}
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$old = @'
                {acceso && <button
'@
$new = @'
                {n.vigencia && n.vigencia !== 'Vigente' && <p className="mt-1 text-xs font-medium text-slate-500">{n.vigencia}</p>}
                {acceso && <button
'@
Patch-Text 'src/components/Notificaciones.jsx' $old $new 1

$path = 'src/pages/Postulaciones.jsx'
$texto = Get-Target $path
if ($texto.Contains('function DetallePreparacionNotificada(')) {
    $inicio = $texto.IndexOf('function DetallePreparacionNotificada(')
    $fin = $texto.IndexOf('function Esqueleto()', $inicio)
    if ($fin -lt 0) { throw 'No se pudo localizar el final del detalle duplicado.' }
    $texto = $texto.Remove($inicio, $fin - $inicio)
    $texto = [regex]::Replace($texto, '(?m)^.*\{seguimientoSolicitado && <DetallePreparacionNotificada.*\r?\n', '')
    $texto = $texto.Replace("  const seguimientoSolicitado = parametros.get('seguimiento');`n", '')
    $pendientes[$path] = $texto
}

$old = @'
const seguimiento = activa || (sinOfertaActual || ['Cancelada', 'Fallida'].includes(resultadoActual?.estado) ? null : resultadoActual);
'@
$new = @'
const seguimiento = objetivo ? resultadoActual : activa || (sinOfertaActual || ['Cancelada', 'Fallida'].includes(resultadoActual?.estado) ? null : resultadoActual);
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
const nombre = seguimiento?.id === activa?.id ? consulta?.oferta?.titulo : seguimiento?.id === ultima?.id ? ultima?.titulo : null;
'@
$new = @'
const nombre = seguimiento?.id === activa?.id ? consulta?.oferta?.titulo : seguimiento?.id === ultima?.id ? ultima?.titulo : seguimiento?.titulo || (seguimiento?.empleoId ? 'Ver oferta relacionada' : null);
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
(consulta.evaluacion?.estado === 'SinCandidatos' ? 'Sin ofertas elegibles' : 'Agente en espera')
'@
$new = @'
(etiquetasEvaluacion[consulta.evaluacion?.estado] || 'Agente en espera')
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
(consulta.evaluacion?.estado === 'SinCandidatos' ? 'Sin ofertas elegibles' : consulta.evaluacion?.estado === 'CupoAgotado' ? 'Cupo agotado' : 'Agente en espera')
'@
$new = @'
(etiquetasEvaluacion[consulta.evaluacion?.estado] || 'Agente en espera')
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
const requiereAprobacion =
'@
$new = @'
const etiquetasEvaluacion = { Evaluando: 'Buscando ofertas', Candidatos: 'Evaluando ofertas', SinCandidatos: 'Sin ofertas elegibles', CupoAgotado: 'Límite diario alcanzado', Desactivado: 'Agente desactivado', PerfilIncompleto: 'Perfil laboral incompleto', ConfiguracionInvalida: 'Configuración inválida', Error: 'Error de evaluación', ErrorPreparacion: 'Error de preparación', Ocupado: 'Agente ocupado' };
const requiereAprobacion =
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
if (idActivo && idActivo !== trabajoAnterior.current) {
'@
$new = @'
if (idActivo && idActivo !== trabajoAnterior.current) {
'@
Patch-Text 'src/components/ActividadPostulacionesIA.jsx' $old $new 1

$old = @'
const ofertaDirecta = useMemo(() => idOferta ? { empleoId: idOferta } : null, [idOferta]);
'@
$new = @'
const ofertaDirecta = useMemo(() => idOferta ? empleos.find(x => x.id === idOferta) || null : null, [idOferta, empleos]);
'@
Patch-Text 'src/pages/Empleos.jsx' $old $new 1

# Corrige secuencias de UTF-8 mal interpretadas y frases visibles verificadas.
$mapa = @{
    # Secuencias construidas con puntos de codigo para evitar comillas tipograficas en PowerShell.
    (([string][char]0x00C3) + [char]0x00A1) = [string][char]0x00E1
    (([string][char]0x00C3) + [char]0x00A9) = [string][char]0x00E9
    (([string][char]0x00C3) + [char]0x00AD) = [string][char]0x00ED
    (([string][char]0x00C3) + [char]0x00B3) = [string][char]0x00F3
    (([string][char]0x00C3) + [char]0x00BA) = [string][char]0x00FA
    (([string][char]0x00C3) + [char]0x00B1) = [string][char]0x00F1
    (([string][char]0x00C3) + [char]0x00BC) = [string][char]0x00FC
    (([string][char]0x00C3) + [char]0x0081) = [string][char]0x00C1
    (([string][char]0x00C3) + [char]0x2030) = [string][char]0x00C9
    (([string][char]0x00C3) + [char]0x201C) = [string][char]0x00D3
    (([string][char]0x00C3) + [char]0x2018) = [string][char]0x00D1
    (([string][char]0x00C2) + [char]0x00B7) = [string][char]0x00B7
    (([string][char]0x00C2) + [char]0x00BF) = [string][char]0x00BF
    (([string][char]0x00C2) + [char]0x00A1) = [string][char]0x00A1
    (([string][char]0x00E2) + [char]0x20AC + [char]0x201C) = [string][char]0x2013
    (([string][char]0x00E2) + [char]0x20AC + [char]0x201D) = [string][char]0x2014
    (([string][char]0x00E2) + [char]0x20AC + [char]0x00A6) = [string][char]0x2026
'No se pudo identificar la version del CV'='No se pudo identificar la versión del CV'; 'Recarga el CV antes'='Recargá el CV antes'; 'Actualiza el listado antes'='Actualizá el listado antes'; 'Actualiza el CV antes'='Actualizá el CV antes'; 'Verifica que el servicio de Postulaciones este ejecutandose y revisa la consola del backend'='Verificá que el servicio de Postulaciones esté ejecutándose y revisá la consola del backend'; 'La oferta ya no esta publicada.'='La oferta ya no está publicada.'; 'La oferta vencio y ya no acepta postulaciones.'='La oferta venció y ya no acepta postulaciones.'; 'Token invalido.'='Token inválido.'; 'Notificacion no encontrada.'='Notificación no encontrada.'; 'Notificacion marcada como leida.'='Notificación marcada como leída.'; 'Todas las notificaciones fueron marcadas como leidas.'='Todas las notificaciones fueron marcadas como leídas.'; 'Notificacion recibida.'='Notificación recibida.'; 'Preparacion no encontrada.'='Preparación no encontrada.'; 'La preparacion cambio de estado.'='La preparación cambió de estado.'; 'La integracion del preparador IA no esta habilitada.'='La integración del preparador IA no está habilitada.'; 'El modo, la configuracion o el cupo cambio antes del envio.'='El modo, la configuración o el cupo cambió antes del envío.'
}
foreach ($archivo in (git ls-files -- src)) {
    if ($archivo -notmatch '\.(jsx?|tsx?|cs)$' -or $archivo -match '/(Migrations|obj|bin)/') { continue }
    $contenido = Get-Target $archivo
    $nuevo = $contenido
    foreach ($clave in $mapa.Keys) { $nuevo = $nuevo.Replace($clave, $mapa[$clave]) }
    if ($nuevo -ne $contenido) { $pendientes[$archivo] = $nuevo }
    elseif ($original.ContainsKey($archivo)) {
        $antes = [Text.Encoding]::UTF8.GetString($original[$archivo].Bytes).TrimStart([char]0xFEFF).Replace("`r`n", "`n").Replace("`r", "`n")
        if ($contenido -eq $antes) { $pendientes.Remove($archivo); $original.Remove($archivo) }
    }
}
Write-Targets
