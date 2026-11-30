const consultas = new Map();
export function limpiarConsultasCompartidas() { consultas.clear(); }

export function consultaCompartida(clave, cargar, signal) {
  if (signal?.aborted) return Promise.reject(new DOMException('Consulta cancelada', 'AbortError'));
  let entrada = consultas.get(clave);
  if (!entrada || entrada.controlador.signal.aborted) {
    const controlador = new AbortController();
    entrada = { controlador, lectores: 0, terminada: false, promesa: null };
    const actual = entrada;
    entrada.promesa = Promise.resolve().then(() => cargar(controlador.signal)).finally(() => {
      actual.terminada = true;
      if (consultas.get(clave) === actual) consultas.delete(clave);
    });
    consultas.set(clave, entrada);
  }
  const actual = entrada;
  actual.lectores++;
  return new Promise((resolve, reject) => {
    let finalizada = false;
    const liberar = () => {
      if (finalizada) return false;
      finalizada = true; signal?.removeEventListener('abort', cancelar);
      actual.lectores--;
      if (!actual.lectores && !actual.terminada) {
        actual.controlador.abort();
        if (consultas.get(clave) === actual) consultas.delete(clave);
      }
      return true;
    };
    const cancelar = () => { if (liberar()) reject(new DOMException('Consulta cancelada', 'AbortError')); };
    signal?.addEventListener('abort', cancelar, { once: true });
    actual.promesa.then(valor => { if (liberar()) resolve(valor); }, error => { if (liberar()) reject(error); });
    if (signal?.aborted) cancelar();
  });
}
