import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/hubs/postulaciones": { target: "http://localhost:5077", changeOrigin: true, ws: true },
      "/hubs/notificaciones": { target: "http://localhost:5078", changeOrigin: true, ws: true },
      "/health/empleos": { target: "http://localhost:5077", changeOrigin: true, rewrite: () => "/health/ready" },
      "/health/usuarios": { target: "http://localhost:5078", changeOrigin: true, rewrite: () => "/health/ready" },
      "/health/chatbot": { target: "http://localhost:5079", changeOrigin: true, rewrite: () => "/health/ready" },
      "/health/recomendaciones": { target: "http://localhost:5080", changeOrigin: true, rewrite: () => "/health/ready" },
      "/api/notificaciones": { target: "http://localhost:5078", changeOrigin: true },
      "/api/auth": { target: "http://localhost:5078", changeOrigin: true },
      "/api/perfil-laboral": { target: "http://localhost:5078", changeOrigin: true },
      "/api/postulaciones/configuracion": { target: "http://localhost:5078", changeOrigin: true },
      "/api/postulaciones": { target: "http://localhost:5077", changeOrigin: true },
      "/api/empleos": {
        target: "http://localhost:5077",
        changeOrigin: true,
      },
      "/api/recomendaciones": {
        target: "http://localhost:5080",
        changeOrigin: true,
      },
      "/api/cvs": {
        target: "http://localhost:5078",
        changeOrigin: true,
      },
      "/api/generacion-cv": {
        target: "http://localhost:5079",
        changeOrigin: true,
      },
      "/api/chats": { target: "http://localhost:5079", changeOrigin: true },
      "/api/analisis-cv": {
        target: "http://localhost:5079",
        changeOrigin: true,
      },
    },
  },
});
