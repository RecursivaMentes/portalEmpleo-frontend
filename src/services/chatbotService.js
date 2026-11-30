import { crearClienteHttp } from './clienteHttp';

const API_URL = import.meta.env.DEV ? '' : import.meta.env.VITE_CHATBOT_API_URL;
const axios = crearClienteHttp(API_URL);

//config para las cookies
const config = {
    withCredentials: true
};

export const crearChat = async (Tipo) => {
    const payload=Tipo?{Tipo}:{};
    try {
        const response = await axios.post(`/api/chats`,payload,config);
        return response.data;
    } catch (error) {

        
        throw new Error(error.response?.data?.message || 'Error al crear Chat');
    }  
}

export const enviarMensaje=async(idChat,Contenido)=>{
    try {
        const response=await axios.post(`/api/chats/${idChat}/mensajes`,{Contenido},config);
        return response.data;
    } catch (error) {

        
        throw new Error(error.response?.data?.message || 'Error al enviar mensaje');
    }
}

export const listarChats=async()=>{
    try {
        const response=await axios.get(`/api/chats`,config)
        return response.data;
    } catch (error) {

        
        throw new Error(error.response?.data?.message || 'Error al listar chats');
    }
}

export const obtenerMensajes=async(idChat, signal)=>{
    try {
        const response=await axios.get(`/api/chats/${idChat}/mensajes`,{...config, signal})
        return response.data;
    } catch (error) {

        
        if (signal?.aborted) throw error;
        throw new Error(error.response?.data?.message || 'Error al obtener mensajes');
    }
}

const rutaChat = id => `/api/chats/${encodeURIComponent(id)}`;
async function datos(operacion) {
    try { const respuesta = await operacion(); return respuesta.data; }
    catch (err) { throw new Error(err.response?.data?.message || err.response?.data?.mensaje || 'No se pudo completar la operación. Volvé a intentarlo.'); }
}
export const renombrarChat = (id, titulo) => datos(() => axios.patch(`${rutaChat(id)}/titulo`, { titulo }));
export const eliminarChat = id => datos(() => axios.delete(rutaChat(id)));
export const listarPropuestasCv = (id, signal) => datos(() => axios.get(`${rutaChat(id)}/propuestas-cv`, { signal }));
export const obtenerPropuestaCv = (id, propuesta, signal) => datos(() => axios.get(`${rutaChat(id)}/propuestas-cv/${encodeURIComponent(propuesta)}`, { signal }));
export const resolverPropuestaCv = (id, propuesta, aprobar) => datos(() => axios.post(`${rutaChat(id)}/propuestas-cv/${encodeURIComponent(propuesta)}/resolver`, { aprobar }));
