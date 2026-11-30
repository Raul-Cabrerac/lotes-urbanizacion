/**
 * WebSocket de los cambios en vivo (docs/DECISIONES.md §22), con la librería `ws`. Comparte el
 * puerto de la API en la ruta /api/tiempo-real; el proxy de Vite la reenvía igual que el resto de
 * /api. Las reglas (quién recibe qué) están en TiempoRealServicio: aquí solo se traduce cada
 * socket a una ConexionEnVivo.
 */
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { ConexionEnVivo } from '../../aplicacion/puertos';
import type { TiempoRealServicio } from '../../aplicacion/servicios/TiempoRealServicio';
import { CIERRE_SIN_AUTENTICAR } from '../../dominio/tiempoReal';

export const RUTA_TIEMPO_REAL = '/api/tiempo-real';
/** Tiempo para mandar el token después de conectarse. */
const PLAZO_AUTENTICACION_MS = 10_000;
/** Cada cuánto se comprueba que el navegador sigue ahí (un ping que responde solo). */
const INTERVALO_LATIDO_MS = 30_000;
/** El único mensaje que se espera del navegador es el token: 4 KB alcanzan de sobra. */
const TAMANO_MAXIMO_MENSAJE = 4096;
const CIERRE_ERROR_INTERNO = 1011;

/** Abre el WebSocket sobre el servidor HTTP de la API. Devuelve la función que lo cierra. */
export function abrirTiempoReal(servidor: Server, servicio: TiempoRealServicio): () => void {
  const wss = new WebSocketServer({ server: servidor, path: RUTA_TIEMPO_REAL, maxPayload: TAMANO_MAXIMO_MENSAJE });
  const vivos = new WeakSet<WebSocket>();

  wss.on('error', (error) => {
    console.error('[tiempo real] Error en el servidor WebSocket:', error instanceof Error ? error.message : error);
  });

  wss.on('connection', (socket) => {
    const conexion: ConexionEnVivo = {
      enviar: (texto) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(texto);
      },
      cerrar: (codigo, motivo) => socket.close(codigo, motivo),
    };
    servicio.conectar(conexion);
    vivos.add(socket);

    const plazo = setTimeout(() => {
      if (!servicio.estaAutenticada(conexion)) socket.close(CIERRE_SIN_AUTENTICAR, 'Falta el token');
    }, PLAZO_AUTENTICACION_MS);

    socket.on('pong', () => vivos.add(socket));
    socket.on('error', (error) => {
      console.error('[tiempo real] Error en la conexión WebSocket:', error instanceof Error ? error.message : error);
      clearTimeout(plazo);
      servicio.desconectar(conexion);
    });
    socket.on('message', (datos) => {
      servicio.recibir(conexion, datos.toString()).catch((error: unknown) => {
        console.error('[tiempo real] No se pudo autenticar la conexión:', error instanceof Error ? error.message : error);
        socket.close(CIERRE_ERROR_INTERNO, 'Error interno');
      });
    });
    socket.on('close', () => {
      clearTimeout(plazo);
      servicio.desconectar(conexion);
    });
  });

  // Una conexión que no respondió el ping anterior se cortó sin avisar (por ejemplo, se perdió la red).
  const latido = setInterval(() => {
    for (const socket of wss.clients) {
      if (!vivos.has(socket)) {
        socket.terminate();
        continue;
      }
      vivos.delete(socket);
      socket.ping();
    }
  }, INTERVALO_LATIDO_MS);

  return () => {
    clearInterval(latido);
    for (const socket of wss.clients) socket.terminate();
    wss.close();
  };
}
