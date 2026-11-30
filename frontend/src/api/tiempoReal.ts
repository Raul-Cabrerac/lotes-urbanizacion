/**
 * Conexión WebSocket con los cambios en vivo (docs/DECISIONES.md §22). Hay una sola por pestaña,
 * abierta mientras hay sesión. El servidor solo avisa qué recurso cambió; cada pantalla que lo
 * escucha vuelve a pedir sus datos por la API.
 */
import { CIERRE_SIN_AUTENTICAR, type MensajeEnVivo, type RecursoEnVivo } from '../dominio';

export type EstadoEnVivo = 'conectando' | 'conectado' | 'desconectado';
/** `'todo'` se avisa al reconectarse: mientras la conexión estuvo cortada pudo cambiar cualquier cosa. */
export type CambioEnVivo = RecursoEnVivo | 'todo';

/** Espera antes de reconectar: se duplica en cada intento fallido, hasta el máximo. */
const ESPERA_INICIAL_MS = 1000;
const ESPERA_MAXIMA_MS = 30_000;

const oyentes = new Set<(cambio: CambioEnVivo) => void>();
const oyentesDelEstado = new Set<() => void>();
let estado: EstadoEnVivo = 'desconectado';

function cambiarEstado(nuevo: EstadoEnVivo): void {
  if (nuevo === estado) return;
  estado = nuevo;
  oyentesDelEstado.forEach((avisar) => avisar());
}

/** Escucha los cambios que avisa el servidor. Devuelve la función que deja de escucharlos. */
export function escucharCambios(oyente: (cambio: CambioEnVivo) => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** Estado de la conexión, para `useSyncExternalStore`. */
export const estadoEnVivo = (): EstadoEnVivo => estado;
export function seguirEstadoEnVivo(avisar: () => void): () => void {
  oyentesDelEstado.add(avisar);
  return () => {
    oyentesDelEstado.delete(avisar);
  };
}

/** Misma máquina y puerto que la página: en desarrollo, el proxy de Vite la reenvía a la API. */
function direccion(): string {
  const protocolo = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocolo}//${window.location.host}/api/tiempo-real`;
}

/**
 * Abre la conexión con el token de la sesión y la mantiene: si se corta, reintenta con esperas
 * crecientes; si el servidor rechaza el token, no reintenta. Devuelve la función que la cierra.
 */
export function conectarEnVivo(token: string): () => void {
  let socket: WebSocket | null = null;
  let activa = true; // pasa a false al cerrar la sesión: los eventos de un socket viejo se ignoran
  let intentosFallidos = 0;
  let yaEstuvoConectada = false;
  let reintento: ReturnType<typeof setTimeout> | undefined;

  const abrir = () => {
    cambiarEstado('conectando');
    const actual = new WebSocket(direccion());
    socket = actual;
    actual.onopen = () => {
      if (!activa || socket !== actual) return;
      actual.send(JSON.stringify({ tipo: 'autenticar', token }));
    };
    actual.onmessage = (evento) => {
      if (!activa || socket !== actual) return;
      let mensaje: MensajeEnVivo;
      try {
        mensaje = JSON.parse(String(evento.data)) as MensajeEnVivo;
      } catch {
        return;
      }
      if (mensaje.tipo === 'listo') {
        intentosFallidos = 0;
        cambiarEstado('conectado');
        if (yaEstuvoConectada) oyentes.forEach((oyente) => oyente('todo'));
        yaEstuvoConectada = true;
        return;
      }
      oyentes.forEach((oyente) => oyente(mensaje.recurso));
    };
    actual.onerror = () => {
      if (actual.readyState === WebSocket.OPEN || actual.readyState === WebSocket.CONNECTING) {
        actual.close();
      }
    };
    actual.onclose = (evento) => {
      if (!activa || socket !== actual) return;
      socket = null;
      cambiarEstado('desconectado');
      if (evento.code === CIERRE_SIN_AUTENTICAR) return;
      const espera = Math.min(ESPERA_MAXIMA_MS, ESPERA_INICIAL_MS * 2 ** intentosFallidos);
      intentosFallidos++;
      reintento = setTimeout(abrir, espera);
    };
  };

  abrir();
  return () => {
    activa = false;
    clearTimeout(reintento);
    socket?.close(1000, 'Fin de la sesión');
    cambiarEstado('desconectado');
  };
}
