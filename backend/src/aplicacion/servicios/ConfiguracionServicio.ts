import {
  combinarConfiguracion,
  CONFIGURACION_POR_DEFECTO,
  validarConfiguracion,
  type Configuracion,
  type ValoresConfiguracion,
} from '../../dominio/configuracion';
import type { FuenteConfiguracion, Reloj, UnidadDeTrabajo, UsuarioActual } from '../puertos';

/**
 * Valores clave del negocio que el administrador cambia desde la pantalla «Configuración»
 * (docs/DECISIONES.md §20): anticipo mínimo, plazo sugerido de la reserva, máximo de cuotas...
 * Los demás servicios la leen por el puerto FuenteConfiguracion.
 */
export class ConfiguracionServicio implements FuenteConfiguracion {
  constructor(
    private readonly uow: UnidadDeTrabajo,
    private readonly reloj: Reloj,
  ) {}

  /** La configuración que rige: lo que guardó el administrador y, para el resto, el valor por defecto. */
  async obtener(): Promise<Configuracion> {
    return combinarConfiguracion(await this.uow.repos.configuracion.obtener());
  }

  /**
   * Cambia los valores indicados; los demás quedan como estaban. Si un solo valor está fuera de
   * rango no se guarda ninguno (CONFIGURACION_INVALIDA). Queda registrado quién y cuándo lo cambió.
   */
  async actualizar(cambios: ValoresConfiguracion, usuario: UsuarioActual): Promise<Configuracion> {
    return this.uow.transaccion(async (repos) => {
      const nueva = combinarConfiguracion(await repos.configuracion.obtener(), cambios);
      validarConfiguracion(nueva);
      await repos.configuracion.guardar(cambios, usuario.id, this.reloj.ahora());
      return nueva;
    });
  }
}

/**
 * Configuración fija con los valores por defecto. La usan los servicios cuando no se les inyecta
 * otra (por ejemplo, en una prueba unitaria que no trata sobre la configuración).
 */
export const CONFIGURACION_FIJA: FuenteConfiguracion = {
  obtener: async () => ({ ...CONFIGURACION_POR_DEFECTO }),
};
