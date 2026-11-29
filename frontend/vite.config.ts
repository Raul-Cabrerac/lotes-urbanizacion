import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// El frontend llama a "/api/..." y Vite reenvía esas peticiones al backend, en el mismo puerto que
// lee backend/src/config.ts (PUERTO, 3000 por defecto; del entorno o del .env.local de la raíz).
// `ws: true` reenvía también el WebSocket de los cambios en vivo (/api/tiempo-real).
const puertoApi = process.env.PUERTO?.trim() || loadEnv('', '..', '').PUERTO?.trim() || '3000';
const proxy = { '/api': { target: `http://localhost:${puertoApi}`, ws: true } };

export default defineConfig({
  plugins: [react()],
  // Las variables se leen del .env.local de la raíz. Solo las que empiezan con VITE_ llegan al
  // navegador: DATABASE_URL y las demás claves del backend nunca salen del servidor.
  envDir: '..',
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
});
