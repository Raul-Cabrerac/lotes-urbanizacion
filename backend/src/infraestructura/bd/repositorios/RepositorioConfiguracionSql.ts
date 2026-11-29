import type { RepositorioConfiguracion } from '../../../aplicacion/puertos';
import { CLAVES_CONFIGURACION, type ClaveConfiguracion, type ValoresConfiguracion } from '../../../dominio/configuracion';
import type { Consultas } from './consultas';

interface FilaConfiguracion {
  clave: string;
  valor: string | number; // NUMERIC llega como texto
}

function esClave(clave: string): clave is ClaveConfiguracion {
  return (CLAVES_CONFIGURACION as string[]).includes(clave);
}

/** Configuración del administrador: una fila por valor que se cambió alguna vez (migración 003). */
export function crearRepositorioConfiguracion(bd: Consultas): RepositorioConfiguracion {
  return {
    async obtener() {
      const filas = await bd.filas<FilaConfiguracion>('SELECT clave, valor FROM configuracion');
      const valores: ValoresConfiguracion = {};
      // Una clave que ya no existe en el dominio (de una versión anterior) se ignora.
      for (const fila of filas) if (esClave(fila.clave)) valores[fila.clave] = Number(fila.valor);
      return valores;
    },

    async guardar(valores, usuarioId, fecha) {
      for (const clave of CLAVES_CONFIGURACION) {
        const valor = valores[clave];
        if (valor === undefined) continue;
        await bd.filas(
          `INSERT INTO configuracion (clave, valor, actualizado_en, actualizado_por_id) VALUES ($1, $2, $3, $4)
           ON CONFLICT (clave) DO UPDATE
             SET valor = EXCLUDED.valor, actualizado_en = EXCLUDED.actualizado_en, actualizado_por_id = EXCLUDED.actualizado_por_id`,
          [clave, valor, fecha, usuarioId],
        );
      }
    },
  };
}
