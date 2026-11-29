// Consigna §12 y docs/DECISIONES.md §20: valores clave del negocio que configura el administrador.
import { describe, expect, it } from 'vitest';
import {
  combinarConfiguracion,
  CONFIGURACION_POR_DEFECTO,
  DEFINICION_CONFIGURACION,
  estaEnRango,
  validarConfiguracion,
  type Configuracion,
} from '../../../src/dominio/configuracion';
import { MAX_CUOTAS } from '../../../src/dominio/planPagos';
import { PORCENTAJE_MINIMO_ANTICIPO } from '../../../src/dominio/reserva';

const configuracion = (cambios: Partial<Configuracion> = {}): Configuracion => ({ ...CONFIGURACION_POR_DEFECTO, ...cambios });

describe('configuracion', () => {
  describe('CONFIGURACION_POR_DEFECTO', () => {
    it('conserva los valores que regían cuando estaban fijos en el código y deja las comisiones en 0 %', () => {
      // Arrange
      const esperada = {
        porcentajeMinimoAnticipo: PORCENTAJE_MINIMO_ANTICIPO,
        diasReservaSugeridos: 7,
        maximoCuotas: MAX_CUOTAS,
        comisionContado: 0,
        comisionCuotas: 0,
        comisionCredito: 0,
        comisionReserva: 0,
      };
      // Act
      const porDefecto = CONFIGURACION_POR_DEFECTO;
      // Assert
      expect(porDefecto).toEqual(esperada);
    });
  });

  describe('combinarConfiguracion', () => {
    it('devuelve los valores por defecto cuando el administrador nunca cambió nada', () => {
      // Arrange
      const guardados = {};
      // Act
      const vigente = combinarConfiguracion(guardados);
      // Assert
      expect(vigente).toEqual(CONFIGURACION_POR_DEFECTO);
    });

    it('usa el valor guardado y completa los demás con su valor por defecto cuando solo se cambió uno', () => {
      // Arrange
      const guardados = { porcentajeMinimoAnticipo: 15 };
      // Act
      const vigente = combinarConfiguracion(guardados);
      // Assert
      expect(vigente).toEqual(configuracion({ porcentajeMinimoAnticipo: 15 }));
    });

    it('aplica los cambios sobre lo guardado cuando recibe las dos fuentes', () => {
      // Arrange
      const guardados = { porcentajeMinimoAnticipo: 15, maximoCuotas: 120 };
      const cambios = { maximoCuotas: 60 };
      // Act
      const vigente = combinarConfiguracion(guardados, cambios);
      // Assert
      expect(vigente).toEqual(configuracion({ porcentajeMinimoAnticipo: 15, maximoCuotas: 60 }));
    });

    it('conserva el valor guardado cuando el cambio de esa clave viene sin definir', () => {
      // Arrange
      const guardados = { diasReservaSugeridos: 10 };
      const cambios = { diasReservaSugeridos: undefined };
      // Act
      const vigente = combinarConfiguracion(guardados, cambios);
      // Assert
      expect(vigente.diasReservaSugeridos).toBe(10);
    });
  });

  describe('estaEnRango', () => {
    const porcentaje = DEFINICION_CONFIGURACION.porcentajeMinimoAnticipo; // 0 a 99, 2 decimales
    const dias = DEFINICION_CONFIGURACION.diasReservaSugeridos; // 1 a 365, enteros

    it.each([
      ['un valor intermedio', 25],
      ['el mínimo exacto (0)', 0],
      ['el máximo exacto (99)', 99],
      ['un valor con 2 decimales', 12.75],
    ] as const)('devuelve true cuando el porcentaje es %s', (_caso, valor) => {
      // Arrange
      const valorPedido = valor;
      // Act
      const enRango = estaEnRango(valorPedido, porcentaje);
      // Assert
      expect(enRango).toBe(true);
    });

    it.each([
      ['negativo', -1],
      ['1 centésimo sobre el máximo', 99.01],
      ['con 3 decimales', 12.755],
      ['un texto', '20'],
      ['NaN', Number.NaN],
    ] as const)('devuelve false cuando el porcentaje es %s', (_caso, valor) => {
      // Arrange
      const valorPedido: unknown = valor;
      // Act
      const enRango = estaEnRango(valorPedido, porcentaje);
      // Assert
      expect(enRango).toBe(false);
    });

    it('devuelve false cuando un valor que solo admite enteros trae decimales', () => {
      // Arrange
      const diasConDecimales = 7.5;
      // Act
      const enRango = estaEnRango(diasConDecimales, dias);
      // Assert
      expect(enRango).toBe(false);
    });
  });

  describe('validarConfiguracion', () => {
    it('no lanza error cuando todos los valores están dentro de su rango', () => {
      // Arrange
      const valida = configuracion({ porcentajeMinimoAnticipo: 20, diasReservaSugeridos: 15, maximoCuotas: 60 });
      // Act
      const validar = () => validarConfiguracion(valida);
      // Assert
      expect(validar).not.toThrow();
    });

    it('no lanza error en el límite: máximo de cuotas igual a MAX_CUOTAS', () => {
      // Arrange
      const enElLimite = configuracion({ maximoCuotas: MAX_CUOTAS });
      // Act
      const validar = () => validarConfiguracion(enElLimite);
      // Assert
      expect(validar).not.toThrow();
    });

    it('lanza CONFIGURACION_INVALIDA cuando el máximo de cuotas supera MAX_CUOTAS por 1', () => {
      // Arrange
      const fueraDeRango = configuracion({ maximoCuotas: MAX_CUOTAS + 1 });
      // Act + Assert
      expect(() => validarConfiguracion(fueraDeRango)).toThrow(expect.objectContaining({ codigo: 'CONFIGURACION_INVALIDA' }));
    });

    it('informa un detalle por cada valor fuera de rango cuando hay dos', () => {
      // Arrange
      const dosMal = configuracion({ diasReservaSugeridos: 0, maximoCuotas: 0 });
      // Act + Assert
      expect(() => validarConfiguracion(dosMal)).toThrow(
        expect.objectContaining({ codigo: 'CONFIGURACION_INVALIDA', detalles: [expect.any(String), expect.any(String)] }),
      );
    });

    it.each([
      ['0 % (la venta al contado no paga comisión)', 0],
      ['el máximo exacto (100 %)', 100],
      ['un porcentaje con 2 decimales', 2.5],
    ] as const)('no lanza error cuando la comisión por venta al contado es %s', (_caso, valor) => {
      // Arrange
      const conComision = configuracion({ comisionContado: valor });
      // Act
      const validar = () => validarConfiguracion(conComision);
      // Assert
      expect(validar).not.toThrow();
    });

    it.each([
      ['1 centésimo sobre el máximo', 100.01],
      ['negativa', -0.01],
    ] as const)('lanza CONFIGURACION_INVALIDA cuando la comisión por reserva es %s', (_caso, valor) => {
      // Arrange
      const fueraDeRango = configuracion({ comisionReserva: valor });
      // Act + Assert
      expect(() => validarConfiguracion(fueraDeRango)).toThrow(expect.objectContaining({ codigo: 'CONFIGURACION_INVALIDA' }));
    });
  });
});
