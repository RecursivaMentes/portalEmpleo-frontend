import { fetchConSesion } from './clienteHttp';
const API_URL = import.meta.env.DEV ? '' : import.meta.env.VITE_RECOMENDACIONES_API_URL;
const USUARIOS_URL = import.meta.env.DEV ? '' : import.meta.env.VITE_USUARIOS_API_URL;

export async function obtenerRecomendaciones(usuarioId, signal) {
  const fetchOptions = {
    credentials: "include", signal,
  };

  let id = usuarioId;

  if (!id) {
    const perfilResponse = await fetchConSesion(
      `${USUARIOS_URL}/api/auth/profile`,
      fetchOptions
    );

    if (perfilResponse.status === 401) {
      throw new Error("Iniciá sesión para consultar tus recomendaciones");
    }

    if (!perfilResponse.ok) {
      throw new Error("No se pudo obtener el usuario autenticado");
    }

    const perfil = await perfilResponse.json();
    id = perfil.id;
  }

  if (!id) {
    throw new Error("El identificador del usuario es obligatorio");
  }

  const response = await fetchConSesion(
    `${API_URL}/api/recomendaciones/usuario/${encodeURIComponent(id)}`,
    fetchOptions
  );

  if (response.status === 401) {
    throw new Error("Iniciá sesión para consultar tus recomendaciones");
  }

  if (!response.ok) {
    throw new Error(`Error al obtener recomendaciones: HTTP ${response.status}`);
  }

  const datos = await response.json();

  return Array.isArray(datos)
    ? datos.map(empleo => ({
        ...empleo,
        requisitosCoincidentes:
          empleo.coincidencias ?? empleo.requisitosCoincidentes ?? []
      }))
    : datos;
}
