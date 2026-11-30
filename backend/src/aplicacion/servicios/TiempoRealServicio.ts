import { ErrorNoAutenticado } from '../../dominio/errores';
import {
  CIERRE_SIN_AUTENTICAR,
  leerTokenDeAutenticacion,
  rolEscuchaRecurso,
  type MensajeEnVivo,
  type RecursoEnVivo,
} from '../../dominio/tiempoReal';
import type { ConexionEnVivo, UsuarioActual } from '../puertos';

/**
 * Usuarios conectados para recibir los cambios en vivo (docs/DECISIONES.md §22). Una conexión
 * recién abierta no recibe nada hasta que manda un token válido.
 */
export class TiempoRealServicio {
  /** Cada conexión con su usuario; `null` mientras no se autenticó. */
  private readonly conexiones = new Map<ConexionEnVivo, UsuarioActual | null>();
  /** Conexiones con una validación de token en curso (evita doble autenticación concurrente). */
  private readonly autenticando = new Set<ConexionEnVivo>();

  constructor(private readonly auth: { usuarioDesdeToken(token: string): Promise<UsuarioActual> }) {}

  conectar(conexion: ConexionEnVivo): void {
    this.conexiones.set(conexion, null);
  }

  desconectar(conexion: ConexionEnVivo): void {
    this.autenticando.delete(conexion);
    this.conexiones.delete(conexion);
  }

  estaAutenticada(conexion: ConexionEnVivo): boolean {
    return Boolean(this.conexiones.get(conexion));
  }

  /** Cuántos usuarios autenticados reciben los avisos. */
  get conectados(): number {
    return [...this.conexiones.values()].filter(Boolean).length;
  }

  /**
   * Primer mensaje de la conexión: el token de la sesión. Con un token válido (el mismo control que
   * en cada petición: un usuario desactivado no entra) responde `listo`; si no, cierra la conexión.
   */
  async recibir(conexion: ConexionEnVivo, texto: string): Promise<void> {
    if (!this.conexiones.has(conexion) || this.estaAutenticada(conexion) || this.autenticando.has(conexion)) return;
    const token = leerTokenDeAutenticacion(texto);
    if (!token) return this.rechazar(conexion);
    this.autenticando.add(conexion);
    try {
      const usuario = await this.auth.usuarioDesdeToken(token);
      if (!this.conexiones.has(conexion)) return;
      this.conexiones.set(conexion, usuario);
      this.enviar(conexion, { tipo: 'listo' });
    } catch (error) {
      if (!(error instanceof ErrorNoAutenticado)) throw error;
      if (this.conexiones.has(conexion)) this.rechazar(conexion);
    } finally {
      this.autenticando.delete(conexion);
    }
  }

  /** Avisa a los usuarios autenticados cuyo rol escucha ese recurso. Devuelve a cuántos avisó. */
  avisar(recurso: RecursoEnVivo): number {
    const destinatarias = [...this.conexiones]
      .filter(([, usuario]) => usuario !== null && rolEscuchaRecurso(usuario.rol, recurso))
      .map(([conexion]) => conexion);
    for (const conexion of destinatarias) this.enviar(conexion, { tipo: 'cambio', recurso });
    return destinatarias.length;
  }

  private enviar(conexion: ConexionEnVivo, mensaje: MensajeEnVivo): void {
    conexion.enviar(JSON.stringify(mensaje));
  }

  private rechazar(conexion: ConexionEnVivo): void {
    this.autenticando.delete(conexion);
    this.conexiones.delete(conexion);
    conexion.cerrar(CIERRE_SIN_AUTENTICAR, 'Sesión inválida');
  }
}
