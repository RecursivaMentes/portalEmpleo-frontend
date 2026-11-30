import { notificarCambioOfertas } from './postulacionesService';

const estados = { postulaciones: false, notificaciones: false };
export const canalDisponible = (canal) => estados[canal] === true;
const emitir = (canal, tipo) => window.dispatchEvent(new CustomEvent('recursiva:tiempo-real', { detail: { canal, tipo } }));
function cambiar(canal, disponible) {
  if (estados[canal] === disponible) return;
  estados[canal] = disponible;
  emitir(canal, 'estado');
}

// Una conexión por servicio y sesión; ningún ID de usuario viaja desde el cliente.
// Las invalidaciones se agrupan para evitar ráfagas de consultas por una transacción.
export function iniciarTiempoReal(usuarioId) {
  if (!usuarioId) return () => {};
  let vigente = true;
  const recursos = [];
  const arrancar = async () => {
    try {
      const { HubConnectionBuilder, HubConnectionState, LogLevel } = await import('@microsoft/signalr');
      if (!vigente) return;
      for (const canal of Object.keys(estados)) {
        const conexion = new HubConnectionBuilder().withUrl(`/hubs/${canal}`, { withCredentials: true })
          .withAutomaticReconnect([0, 2000, 5000, 10000, 30000]).configureLogging(LogLevel.Warning).build();
        let reintento = null, agrupado = null, datos = false, ciclo = false;
        const invalidar = (tipo) => {
          if (!vigente) return;
          if (tipo === 'datos') datos = true; else ciclo = true;
          if (agrupado !== null) return;
          agrupado = window.setTimeout(() => {
            agrupado = null;
            if (!vigente) return;
            if (datos) {
              if (canal === 'postulaciones') notificarCambioOfertas('signalr');
              emitir(canal, 'datos');
            } else if (ciclo) emitir(canal, 'ciclo');
            datos = false; ciclo = false;
          }, 180);
        };
        conexion.on('DatosActualizados', () => invalidar('datos'));
        conexion.on('CicloActualizado', () => invalidar('ciclo'));
        conexion.on('EstadoCanal', (disponible) => {
          if (!vigente) return;
          cambiar(canal, disponible === true);
          if (disponible) invalidar('datos');
        });
        const programar = () => {
          if (!vigente || reintento !== null) return;
          reintento = window.setTimeout(() => { reintento = null; conectar(); }, 10000);
        };
        async function conectar() {
          if (!vigente || conexion.state !== HubConnectionState.Disconnected) return;
          try { await conexion.start(); if (!vigente) await conexion.stop(); }
          catch { if (vigente) { cambiar(canal, false); programar(); } }
        }
        conexion.onreconnecting(() => { if (vigente) cambiar(canal, false); });
        conexion.onreconnected(() => invalidar('datos'));
        conexion.onclose(() => { if (vigente) { cambiar(canal, false); programar(); } });
        recursos.push(() => {
          window.clearTimeout(reintento); window.clearTimeout(agrupado);
          cambiar(canal, false); void conexion.stop().catch(() => {});
        });
        void conectar();
      }
    } catch { /* Sin SignalR: los componentes conservan su actualización HTTP. */ }
  };
  void arrancar();
  return () => { vigente = false; recursos.forEach(cerrar => cerrar()); };
}
