import axios from 'axios';
export const crearClienteHttp = (baseURL) => axios.create({ baseURL, withCredentials: true });
export const clienteHttp = crearClienteHttp();
