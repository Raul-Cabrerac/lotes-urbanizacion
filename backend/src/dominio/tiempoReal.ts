/**
 * Actualización en vivo (docs/DECISIONES.md §22): cuando un usuario cambia algo, los demás reciben
 * un aviso por WebSocket y vuelven a pedir lo que están viendo. El aviso dice solo qué recurso
 * cambió, nunca los datos: cada pantalla los pide por la API, con sus permisos de siempre.
 */

import type { Rol } from './tipos';

/** Los recursos cuyos cambios se avisan: el primer tramo de su ruta (`/api/<recurso>/...`). */
export const RECURSOS_EN_VIVO = [
  'proyectos',
  'lotes',
  'clientes',
  'reservas',
  'ventas',
  'pagos',
  'usuarios',
  'configuracion',
] as const;
export type RecursoEnVivo = (typeof RECURSOS_EN_VIVO)[number];

/**
 * Código con que el servidor cierra una conexión sin token válido: el navegador no reintenta. Los
 * WebSocket reservan del 4000 al 4999 para la aplicación; 4401 recuerda al 401 de HTTP.
 */
export const CIERRE_SIN_AUTENTICAR = 4401;

/** Mensaje que el servidor envía a cada usuario conectado. */
export type MensajeEnVivo = { tipo: 'listo' } | { tipo: 'cambio'; recurso: RecursoEnVivo };

const METODOS_QUE_CAMBIAN = ['POST', 'PUT', 'PATCH', 'DELETE'];

/** Rutas POST que solo calculan una vista previa: no guardan nada. */
const POST_SIN_CAMBIOS = ['/api/ventas/simular-plan', '/api/lotes/analizar-geometria'];

/**
 * El recurso que cambió una petición, o `null` si no cambió datos: una consulta (GET), una
 * petición rechazada (4xx o 5xx), una vista previa o una ruta fuera de la lista.
 */
export function recursoCambiado(metodo: string, ruta: string, estadoHttp: number): RecursoEnVivo | null {
  if (!METODOS_QUE_CAMBIAN.includes(metodo.toUpperCase())) return null;
  if (estadoHttp < 200 || estadoHttp > 299) return null;
  const camino = (ruta.split('?')[0] ?? '').replace(/\/+$/, '');
  if (POST_SIN_CAMBIOS.includes(camino)) return null;
  const [prefijo, recurso] = camino.split('/').filter(Boolean);
  if (prefijo !== 'api') return null;
  return RECURSOS_EN_VIVO.find((r) => r === recurso) ?? null;
}

const RECURSOS_POR_ROL: Record<Rol, readonly RecursoEnVivo[]> = {
  ADMIN: RECURSOS_EN_VIVO,
  ASESOR: ['proyectos', 'lotes', 'clientes', 'reservas', 'ventas', 'pagos', 'configuracion'],
  CLIENTE: ['reservas', 'ventas', 'pagos'],
};

/** Indica si un usuario con ese rol necesita recibir avisos de cambio para el recurso dado. */
export function rolEscuchaRecurso(rol: Rol, recurso: RecursoEnVivo): boolean {
  return RECURSOS_POR_ROL[rol].includes(recurso);
}

/**
 * El token del primer mensaje del navegador: `{"tipo":"autenticar","token":"..."}`. El navegador
 * no puede enviar el encabezado Authorization al abrir un WebSocket, y el token en la URL quedaría
 * en los registros del servidor. Devuelve `null` si el mensaje no tiene esa forma.
 */
export function leerTokenDeAutenticacion(texto: string): string | null {
  let mensaje: unknown;
  try {
    mensaje = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof mensaje !== 'object' || mensaje === null) return null;
  const { tipo, token } = mensaje as { tipo?: unknown; token?: unknown };
  return tipo === 'autenticar' && typeof token === 'string' && token.length > 0 ? token : null;
}
