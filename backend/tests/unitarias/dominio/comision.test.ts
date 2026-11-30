// Consigna §9 y docs/DECISIONES.md §24: comisión del asesor según la condición de pago (contado, cuotas, crédito financiado y reserva).
import { describe, expect, it } from 'vitest';
import {
  aplicarPorcentaje,
  calcularComisionReserva,
  calcularComisionVenta,
  porcentajeComisionDeVenta,
  resumirComisiones,
  type Comision,
  type VentaComisionable,
} from '../../../src/dominio/comision';

const venta = (cambios: Partial<VentaComisionable> = {}): VentaComisionable => ({
  modalidad: 'FINANCIADO',
  estado: 'VIGENTE',
  precioPactado: 72000,
  porcentajeComision: 2,
  ...cambios,
});

const comision = (total: number, ganada: number, estado: Comision['estado']): Comision => ({
  base: 0,
  porcentaje: 0,
  total,
  ganada,
  pendiente: estado === 'ANULADA' ? 0 : total - ganada,
  estado,
});

describe('comision', () => {
  describe('porcentajeComisionDeVenta', () => {
    const configuracion = { comisionContado: 3, comisionCuotas: 2, comisionCredito: 1.5 };

    it.each([
      ['CONTADO', 3],
      ['FINANCIADO', 2],
      ['CREDITO_BANCARIO', 1.5],
    ] as const)('devuelve el porcentaje que fijó el administrador cuando la modalidad es %s', (modalidad, esperado) => {
      // Arrange
      const condicion = modalidad;
      // Act
      const porcentaje = porcentajeComisionDeVenta(condicion, configuracion);
      // Assert
      expect(porcentaje).toBe(esperado);
    });
  });

  describe('aplicarPorcentaje', () => {
    it.each([
      ['el 3 % de Bs 78.000', 78000, 3, 2340],
      ['el 0 % (sin comisión)', 78000, 0, 0],
      ['el 100 % (límite)', 7500, 100, 7500],
      ['redondeado al centavo', 33333.33, 1.5, 500],
    ] as const)('calcula %s', (_caso, monto, porcentaje, esperado) => {
      // Arrange
      const base = monto;
      // Act
      const resultado = aplicarPorcentaje(base, porcentaje);
      // Assert
      expect(resultado).toBe(esperado);
    });
  });

  describe('calcularComisionVenta', () => {
    it('gana la comisión entera al firmar cuando la venta es al contado y quedó saldada', () => {
      // Arrange
      const contado = venta({ modalidad: 'CONTADO', precioPactado: 78000, porcentajeComision: 3 });
      // Act
      const resultado = calcularComisionVenta(contado, 78000);
      // Assert
      expect(resultado).toEqual({ base: 78000, porcentaje: 3, total: 2340, ganada: 2340, pendiente: 0, estado: 'GANADA' });
    });

    it('vuelve a PENDIENTE cuando se anuló el pago de una venta al contado', () => {
      // Arrange
      const contado = venta({ modalidad: 'CONTADO', precioPactado: 78000, porcentajeComision: 3 });
      // Act
      const resultado = calcularComisionVenta(contado, 0);
      // Assert
      expect(resultado).toMatchObject({ ganada: 0, pendiente: 2340, estado: 'PENDIENTE' });
    });

    it('gana en proporción a lo cobrado cuando la venta es en cuotas (Bs 17.000 de Bs 72.000)', () => {
      // Arrange
      const enCuotas = venta();
      // Act
      const resultado = calcularComisionVenta(enCuotas, 17000);
      // Assert
      expect(resultado).toEqual({ base: 72000, porcentaje: 2, total: 1440, ganada: 340, pendiente: 1100, estado: 'PARCIAL' });
    });

    it('queda PENDIENTE cuando la venta en cuotas todavía no tiene pagos', () => {
      // Arrange
      const enCuotas = venta();
      // Act
      const resultado = calcularComisionVenta(enCuotas, 0);
      // Assert
      expect(resultado).toMatchObject({ ganada: 0, pendiente: 1440, estado: 'PENDIENTE' });
    });

    it('queda GANADA cuando la venta en cuotas quedó saldada', () => {
      // Arrange
      const enCuotas = venta();
      // Act
      const resultado = calcularComisionVenta(enCuotas, 72000);
      // Assert
      expect(resultado).toMatchObject({ ganada: 1440, pendiente: 0, estado: 'GANADA' });
    });

    it('sigue PARCIAL con Bs 0,01 por ganar cuando a la venta en cuotas le falta cobrar Bs 0,01 (límite)', () => {
      // Arrange
      const enCuotas = venta();
      // Act
      const resultado = calcularComisionVenta(enCuotas, 71999.99);
      // Assert
      expect(resultado).toMatchObject({ ganada: 1439.99, pendiente: 0.01, estado: 'PARCIAL' });
    });

    it('trunca al centavo lo ganado en cuotas: Bs 66,6667 se gana como Bs 66,66', () => {
      // Arrange
      const enCuotas = venta({ precioPactado: 10000, porcentajeComision: 1 });
      // Act
      const resultado = calcularComisionVenta(enCuotas, 6666.67);
      // Assert
      expect(resultado.ganada).toBe(66.66);
    });

    it('no gana nada mientras la entidad no paga el desembolso cuando la venta es con crédito financiado', () => {
      // Arrange
      const credito = venta({ modalidad: 'CREDITO_BANCARIO', precioPactado: 75000, porcentajeComision: 1.5 });
      // Act
      const resultado = calcularComisionVenta(credito, 15000); // solo la cuota inicial
      // Assert
      expect(resultado).toEqual({ base: 75000, porcentaje: 1.5, total: 1125, ganada: 0, pendiente: 1125, estado: 'PENDIENTE' });
    });

    it('gana la comisión entera cuando se cobra el desembolso del crédito financiado', () => {
      // Arrange
      const credito = venta({ modalidad: 'CREDITO_BANCARIO', precioPactado: 75000, porcentajeComision: 1.5 });
      // Act
      const resultado = calcularComisionVenta(credito, 75000);
      // Assert
      expect(resultado).toMatchObject({ ganada: 1125, pendiente: 0, estado: 'GANADA' });
    });

    it.each(['CONTADO', 'FINANCIADO', 'CREDITO_BANCARIO'] as const)(
      'anula la comisión y no gana nada cuando la venta %s está ANULADA',
      (modalidad) => {
        // Arrange
        const anulada = venta({ modalidad, estado: 'ANULADA' });
        // Act
        const resultado = calcularComisionVenta(anulada, 72000);
        // Assert
        expect(resultado).toEqual({ base: 72000, porcentaje: 2, total: 1440, ganada: 0, pendiente: 0, estado: 'ANULADA' });
      },
    );

    it('devuelve total 0 cuando la venta se registró sin comisión (0 %)', () => {
      // Arrange
      const sinComision = venta({ porcentajeComision: 0 });
      // Act
      const resultado = calcularComisionVenta(sinComision, 17000);
      // Assert
      expect(resultado).toMatchObject({ total: 0, ganada: 0, pendiente: 0 });
    });
  });

  describe('calcularComisionReserva', () => {
    it('gana al reservar el porcentaje del anticipo', () => {
      // Arrange
      const reserva = { anticipo: 7500, porcentajeComision: 10 };
      // Act
      const resultado = calcularComisionReserva(reserva);
      // Assert
      expect(resultado).toEqual({ base: 7500, porcentaje: 10, total: 750, ganada: 750, pendiente: 0, estado: 'GANADA' });
    });

    it('devuelve total 0 cuando la reserva no tiene anticipo (reservas anteriores al anticipo)', () => {
      // Arrange
      const reserva = { anticipo: 0, porcentajeComision: 10 };
      // Act
      const resultado = calcularComisionReserva(reserva);
      // Assert
      expect(resultado.total).toBe(0);
    });
  });

  describe('resumirComisiones', () => {
    it('suma total, ganada y pendiente sin contar las comisiones anuladas', () => {
      // Arrange
      const comisiones = [comision(2340, 2340, 'GANADA'), comision(1440, 340, 'PARCIAL'), comision(500, 0, 'ANULADA')];
      // Act
      const resumen = resumirComisiones(comisiones);
      // Assert
      expect(resumen).toEqual({ total: 3780, ganada: 2680, pendiente: 1100 });
    });

    it('devuelve todo en 0 cuando no hay comisiones', () => {
      // Arrange
      const comisiones: Comision[] = [];
      // Act
      const resumen = resumirComisiones(comisiones);
      // Assert
      expect(resumen).toEqual({ total: 0, ganada: 0, pendiente: 0 });
    });
  });
});
