/**
 * Cómo se presenta cada valor de los enums del dominio: el color y la etiqueta de cada estado
 * (lote, proyecto, reserva, venta, cuota y pago), el texto de cada modalidad y el nombre de cada
 * rol. Es el único lugar con esos datos: la insignia, el mapa, la leyenda, los contadores, las
 * listas y las tablas los leen de aquí.
 */
import type { CSSProperties } from 'react';
import type {
  CondicionComision,
  EstadoComision,
  EstadoCuota,
  EstadoLote,
  EstadoPago,
  EstadoProyecto,
  EstadoReserva,
  EstadoVenta,
  ModalidadPago,
  Rol,
} from '../dominio';
import { plural } from './formato';

export type Estado = EstadoLote | EstadoProyecto | EstadoReserva | EstadoVenta | EstadoCuota | EstadoPago | EstadoComision;

/** Tono de la insignia: la clase `insignia-<tono>` de estilos.css pone el texto y el fondo. */
type Tono = 'verde' | 'ambar' | 'rojo' | 'gris' | 'azul';

/**
 * Color fuerte de cada tono, en hexadecimal porque Google Maps no lee variables CSS. La interfaz
 * lo recibe por la variable `--color-estado` (punto de la insignia, leyenda, contadores...).
 */
const COLOR_TONO: Record<Tono, string> = {
  verde: '#22c55e',
  ambar: '#eab308',
  rojo: '#ef4444',
  gris: '#9ca3af',
  azul: '#3b82f6',
};

export interface AspectoEstado {
  tono: Tono;
  /** Color para Google Maps y para `--color-estado`. */
  color: string;
  /** 'Disponible' */
  etiqueta: string;
  /** 'Disponibles' */
  plural: string;
}

function aspecto(tono: Tono, etiqueta: string, plural: string): AspectoEstado {
  return { tono, color: COLOR_TONO[tono], etiqueta, plural };
}

export const ASPECTO_ESTADO: Record<Estado, AspectoEstado> = {
  // Lote
  DISPONIBLE: aspecto('verde', 'Disponible', 'Disponibles'),
  RESERVADO: aspecto('ambar', 'Reservado', 'Reservados'),
  VENDIDO: aspecto('rojo', 'Vendido', 'Vendidos'),
  BLOQUEADO: aspecto('gris', 'Bloqueado', 'Bloqueados'),
  // Proyecto
  BORRADOR: aspecto('gris', 'Borrador', 'Borradores'),
  PUBLICADO: aspecto('verde', 'Publicado', 'Publicados'),
  // Reserva
  ACTIVA: aspecto('ambar', 'Activa', 'Activas'),
  CANCELADA: aspecto('rojo', 'Cancelada', 'Canceladas'),
  VENCIDA: aspecto('gris', 'Vencida', 'Vencidas'),
  CONVERTIDA: aspecto('verde', 'Convertida', 'Convertidas en venta'),
  // Venta
  VIGENTE: aspecto('verde', 'Vigente', 'Vigentes'),
  ANULADA: aspecto('gris', 'Anulada', 'Anuladas'),
  // Cuota (para cuota VENCIDA usar ASPECTO_ESTADO_CUOTA, que la muestra en rojo como alerta)
  PENDIENTE: aspecto('ambar', 'Pendiente', 'Pendientes'),
  PAGADA: aspecto('verde', 'Pagada', 'Pagadas'),
  // Pago
  VALIDO: aspecto('verde', 'Válido', 'Válidos'),
  ANULADO: aspecto('gris', 'Anulado', 'Anulados'),
  // Comisión (PENDIENTE es también de la cuota; ANULADA, de la venta)
  PARCIAL: aspecto('azul', 'Parcial', 'Parciales'),
  GANADA: aspecto('verde', 'Ganada', 'Ganadas'),
};

/** Aspecto propio de los estados de cuota: una cuota VENCIDA es alerta roja, a diferencia de la reserva vencida (gris). */
export const ASPECTO_ESTADO_CUOTA: Record<EstadoCuota, AspectoEstado> = {
  PENDIENTE: ASPECTO_ESTADO.PENDIENTE,
  PAGADA: ASPECTO_ESTADO.PAGADA,
  VENCIDA: aspecto('rojo', 'Vencida', 'Vencidas'),
};

/** El color del estado en la variable `--color-estado`, para el `style` de un elemento. */
export function estiloEstado(estado: Estado, aspectoPersonalizado?: AspectoEstado): CSSProperties {
  return { '--color-estado': (aspectoPersonalizado ?? ASPECTO_ESTADO[estado]).color } as CSSProperties;
}

/** Borde del lote seleccionado y trazo del polígono que se dibuja (el mismo azul que --seleccion). */
export const COLOR_SELECCION = COLOR_TONO.azul;

/** docs/DECISIONES.md §24: FINANCIADO son cuotas con la empresa; el crédito financiado lo paga una entidad. */
export const ETIQUETA_MODALIDAD: Record<ModalidadPago, string> = {
  CONTADO: 'Al contado',
  FINANCIADO: 'En cuotas',
  CREDITO_BANCARIO: 'Crédito financiado',
};

/** La condición de pago de una venta en una línea: «En 12 cuotas», «Crédito financiado · Banco Unión». */
export function describirModalidad(venta: { modalidad: ModalidadPago; numeroCuotas: number; entidadFinanciera: string }): string {
  if (venta.modalidad === 'FINANCIADO') return `En ${plural(venta.numeroCuotas, 'cuota', 'cuotas')}`;
  if (venta.modalidad === 'CREDITO_BANCARIO') return `${ETIQUETA_MODALIDAD.CREDITO_BANCARIO} · ${venta.entidadFinanciera}`;
  return ETIQUETA_MODALIDAD[venta.modalidad];
}

/** Qué origina cada comisión: la modalidad de la venta o la reserva. */
export const ETIQUETA_CONDICION_COMISION: Record<CondicionComision, string> = {
  ...ETIQUETA_MODALIDAD,
  RESERVA: 'Reserva',
};

export const NOMBRE_ROL: Record<Rol, string> = {
  ADMIN: 'Administrador',
  ASESOR: 'Asesor comercial',
  CLIENTE: 'Cliente',
};
