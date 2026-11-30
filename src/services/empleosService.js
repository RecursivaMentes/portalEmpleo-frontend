import { consultaCompartida } from './consultasCompartidas';

const API_URL = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL || '');

function parametrosEmpleos(filtros) {
  return new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor !== '' && valor !== null && valor !== undefined));
}

async function consultarEmpleos(ruta, signal, permiteNoEncontrado = false) {
  const response = await fetch(`${API_URL}${ruta}`, { signal, credentials: 'omit' });
  if (response.status === 404 && permiteNoEncontrado) return null;
  if (!response.ok) throw new Error('No se pudieron consultar las ofertas. Volvé a intentarlo.');
  return response.json();
}

export function obtenerPaginaEmpleos(filtros, pagina, porPagina, signal) {
  const ruta = `/api/empleos/paginados?${parametrosEmpleos({ ...filtros, pagina, porPagina })}`;
  return consultaCompartida(`publico:${ruta}`, s => consultarEmpleos(ruta, s), signal);
}

export function obtenerEmpleo(id, signal) {
  const ruta = `/api/empleos/${encodeURIComponent(id)}`;
  return consultaCompartida(`publico:${ruta}`, s => consultarEmpleos(ruta, s, true), signal);
}

export async function obtenerEmpleosPorIds(ids, signal) {
  const unicos = [...new Set(ids.filter(Boolean))].sort();
  const ofertas = [];
  for (let i = 0; i < unicos.length; i += 100) {
    const ruta = `/api/empleos/referencias?${new URLSearchParams({ ids: unicos.slice(i, i + 100).join(',') })}`;
    const lote = await consultaCompartida(`publico:${ruta}`, s => consultarEmpleos(ruta, s), signal);
    ofertas.push(...lote);
  }
  return ofertas;
}

export async function obtenerEmpleos(filtros = {}, signal) {
  const params = new URLSearchParams();

  Object.entries(filtros).forEach(([clave, valor]) => {
    if (valor !== "" && valor !== null && valor !== undefined) {
      params.append(clave, valor);
    }
  });

  const response = await fetch(
    `${API_URL}/api/empleos?${params.toString()}`, { signal }
  );

  if (!response.ok) {
    throw new Error("No se pudieron obtener los empleos");
  }

  return response.json();
}