/**
 * Valores clave del negocio que el administrador cambia desde la pantalla «Configuración»
 * (docs/DECISIONES.md §20). Cada valor tiene un valor por defecto, el que regía cuando estaba fijo
 * en el código, y un rango válido. Esta tabla es la única lista: la validación del backend y el
 * formulario de la interfaz se arman con ella.
 */
import { ErrorReglaNegocio } from './errores';
import { MAX_CUOTAS } from './planPagos';
import { PORCENTAJE_MINIMO_ANTICIPO } from './reserva';

export interface Configuracion {
  /** Porcentaje del precio del lote que se exige, como mínimo, de anticipo para reservarlo. */
  porcentajeMinimoAnticipo: number;
  /** Días de plazo que propone el formulario de reserva (una sugerencia, no una regla). */
  diasReservaSugeridos: number;
  /** Máximo de cuotas mensuales que admite una venta en cuotas. */
  maximoCuotas: number;
}

export type ClaveConfiguracion = keyof Configuracion;

export interface DefinicionValor {
  /** Texto del formulario: 'Anticipo mínimo de la reserva'. */
  etiqueta: string;
  /** '%', 'días', 'cuotas'. */
  unidad: string;
  minimo: number;
  maximo: number;
  /** 0: solo enteros; 2: hasta dos decimales. */
  decimales: 0 | 2;
  porDefecto: number;
}

export const DEFINICION_CONFIGURACION: Readonly<Record<ClaveConfiguracion, DefinicionValor>> = {
  porcentajeMinimoAnticipo: {
    etiqueta: 'Anticipo mínimo de la reserva',
    unidad: '%',
    minimo: 0,
    maximo: 99,
    decimales: 2,
    porDefecto: PORCENTAJE_MINIMO_ANTICIPO,
  },
  diasReservaSugeridos: {
    etiqueta: 'Plazo sugerido de la reserva',
    unidad: 'días',
    minimo: 1,
    maximo: 365,
    decimales: 0,
    porDefecto: 7,
  },
  maximoCuotas: {
    etiqueta: 'Máximo de cuotas de una venta',
    unidad: 'cuotas',
    minimo: 1,
    maximo: MAX_CUOTAS,
    decimales: 0,
    porDefecto: MAX_CUOTAS,
  },
};

export const CLAVES_CONFIGURACION = Object.keys(DEFINICION_CONFIGURACION) as ClaveConfiguracion[];

/** La configuración cuando el administrador todavía no cambió nada. */
export const CONFIGURACION_POR_DEFECTO: Readonly<Configuracion> = combinarConfiguracion();

/** Valores que pueden faltar o venir sin definir (lo guardado en la base, lo que se pide cambiar). */
export type ValoresConfiguracion = Partial<Record<ClaveConfiguracion, number | undefined>>;

/**
 * La configuración que rige: para cada clave, el valor de la última fuente que lo trae y, si
 * ninguna lo trae, su valor por defecto. `combinarConfiguracion(guardados, cambios)` aplica los
 * cambios sobre lo guardado.
 */
export function combinarConfiguracion(...fuentes: ValoresConfiguracion[]): Configuracion {
  const valorDe = (clave: ClaveConfiguracion) =>
    fuentes.reduce<number>((actual, fuente) => fuente[clave] ?? actual, DEFINICION_CONFIGURACION[clave].porDefecto);
  return {
    porcentajeMinimoAnticipo: valorDe('porcentajeMinimoAnticipo'),
    diasReservaSugeridos: valorDe('diasReservaSugeridos'),
    maximoCuotas: valorDe('maximoCuotas'),
  };
}

/** true si el valor es un número dentro del rango y con los decimales que admite su definición. */
export function estaEnRango(valor: unknown, definicion: DefinicionValor): boolean {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return false;
  if (valor < definicion.minimo || valor > definicion.maximo) return false;
  const escalado = valor * 10 ** definicion.decimales;
  return Math.abs(escalado - Math.round(escalado)) < 1e-9;
}

/**
 * Lo que el administrador guarda debe respetar el rango de cada valor. Junta todos los valores
 * fuera de rango en `detalles` (uno por línea) para mostrarlos juntos en el formulario.
 */
export function validarConfiguracion(configuracion: Configuracion): void {
  const errores = CLAVES_CONFIGURACION.filter(
    (clave) => !estaEnRango(configuracion[clave], DEFINICION_CONFIGURACION[clave]),
  ).map((clave) => describirRango(DEFINICION_CONFIGURACION[clave]));
  if (errores.length > 0) {
    throw new ErrorReglaNegocio('CONFIGURACION_INVALIDA', 'Hay valores de la configuración fuera de rango.', errores);
  }
}

function describirRango(d: DefinicionValor): string {
  const tipo = d.decimales === 0 ? 'un número entero' : 'un número con hasta 2 decimales';
  return `${d.etiqueta}: debe ser ${tipo} entre ${d.minimo} y ${d.maximo} ${d.unidad}.`;
}
