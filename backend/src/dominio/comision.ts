/**
 * Comisión del asesor según la condición de pago (docs/DECISIONES.md §24).
 *
 * El porcentaje lo fija el administrador en «Configuración» y queda congelado en la venta o la
 * reserva al registrarla: si después cambia, las operaciones ya hechas conservan el suyo, igual que
 * el precio pactado. Lo que se gana NO se guarda: se calcula con lo cobrado, como el saldo.
 *
 * - Al contado y crédito financiado: se gana entera cuando la venta queda saldada (al contado, al
 *   firmar; con crédito, cuando se cobra el desembolso de la entidad).
 * - En cuotas: se gana en proporción a lo cobrado (comisión × pagado ÷ precio pactado, truncado
 *   al centavo).
 * - Reserva: un porcentaje del anticipo, ganado al reservar.
 * - Venta anulada: la comisión queda anulada (no se gana nada).
 */
import type { Configuracion } from './configuracion';
import { comparar, redondear, restar, sumar } from './dinero';
import { MODALIDADES_PAGO, type EstadoVenta, type ModalidadPago } from './tipos';

export const ESTADOS_COMISION = ['PENDIENTE', 'PARCIAL', 'GANADA', 'ANULADA'] as const;
export type EstadoComision = (typeof ESTADOS_COMISION)[number];

/** Lo que origina la comisión: una de las modalidades de venta o una reserva. */
export const CONDICIONES_COMISION = [...MODALIDADES_PAGO, 'RESERVA'] as const;
export type CondicionComision = (typeof CONDICIONES_COMISION)[number];

export interface Comision {
  /** Sobre qué se calcula: el precio pactado de la venta o el anticipo de la reserva. */
  base: number;
  porcentaje: number;
  /** La comisión completa: base × porcentaje. */
  total: number;
  /** Lo ganado hasta hoy. */
  ganada: number;
  /** Lo que falta ganar (0 si está anulada). */
  pendiente: number;
  estado: EstadoComision;
}

/** El porcentaje de comisión de cada modalidad, de la configuración vigente al vender. */
export function porcentajeComisionDeVenta(
  modalidad: ModalidadPago,
  configuracion: Pick<Configuracion, 'comisionContado' | 'comisionCuotas' | 'comisionCredito'>,
): number {
  const porModalidad: Record<ModalidadPago, number> = {
    CONTADO: configuracion.comisionContado,
    FINANCIADO: configuracion.comisionCuotas,
    CREDITO_BANCARIO: configuracion.comisionCredito,
  };
  return porModalidad[modalidad];
}

/** monto × porcentaje ÷ 100, redondeado al centavo. */
export function aplicarPorcentaje(monto: number, porcentaje: number): number {
  return redondear((monto * porcentaje) / 100);
}

export interface VentaComisionable {
  modalidad: ModalidadPago;
  estado: EstadoVenta;
  precioPactado: number;
  porcentajeComision: number;
}

/**
 * La comisión de una venta con lo cobrado hasta hoy. `totalPagado` es el de resumirPlan: los pagos
 * anulados no cuentan, así que si se anula un pago la comisión ganada baja.
 */
export function calcularComisionVenta(venta: VentaComisionable, totalPagado: number): Comision {
  const total = aplicarPorcentaje(venta.precioPactado, venta.porcentajeComision);
  if (venta.estado === 'ANULADA') {
    return { base: venta.precioPactado, porcentaje: venta.porcentajeComision, total, ganada: 0, pendiente: 0, estado: 'ANULADA' };
  }
  return armarComision(venta.precioPactado, venta.porcentajeComision, total, ganadaDeLaVenta(venta, total, totalPagado));
}

function ganadaDeLaVenta(venta: VentaComisionable, total: number, totalPagado: number): number {
  const saldada = comparar(totalPagado, venta.precioPactado) >= 0;
  if (saldada) return total;
  return venta.modalidad === 'FINANCIADO' ? proporcional(total, totalPagado, venta.precioPactado) : 0;
}

/**
 * total × pagado ÷ precio, truncado al centavo: no se adelanta comisión de lo que todavía no se
 * cobró. El 1e-6 absorbe el error de la coma flotante (33 999,9999999 centavos son 34 000).
 */
function proporcional(total: number, pagado: number, precio: number): number {
  const centavos = Math.floor((total * 100 * pagado) / precio + 1e-6);
  return redondear(centavos / 100);
}

/** La comisión de una reserva: un porcentaje del anticipo, ganado al reservar. */
export function calcularComisionReserva(reserva: { anticipo: number; porcentajeComision: number }): Comision {
  const total = aplicarPorcentaje(reserva.anticipo, reserva.porcentajeComision);
  return armarComision(reserva.anticipo, reserva.porcentajeComision, total, total);
}

function armarComision(base: number, porcentaje: number, total: number, ganada: number): Comision {
  const pendiente = restar(total, ganada);
  const estado: EstadoComision =
    comparar(pendiente, 0) <= 0 ? 'GANADA' : comparar(ganada, 0) > 0 ? 'PARCIAL' : 'PENDIENTE';
  return { base, porcentaje, total, ganada, pendiente, estado };
}

export interface ResumenComisiones {
  /** Suma de las comisiones no anuladas. */
  total: number;
  ganada: number;
  pendiente: number;
}

/** Totales de un conjunto de comisiones; las anuladas no suman. */
export function resumirComisiones(comisiones: readonly Comision[]): ResumenComisiones {
  const vigentes = comisiones.filter((c) => c.estado !== 'ANULADA');
  return {
    total: sumar(...vigentes.map((c) => c.total)),
    ganada: sumar(...vigentes.map((c) => c.ganada)),
    pendiente: sumar(...vigentes.map((c) => c.pendiente)),
  };
}
