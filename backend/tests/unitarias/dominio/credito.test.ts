// Consigna §9 y docs/DECISIONES.md §24: el crédito financiado exige la entidad financiera que paga el desembolso.
import { describe, expect, it } from 'vitest';
import { entidadFinancieraDeLaVenta } from '../../../src/dominio/credito';

describe('credito', () => {
  describe('entidadFinancieraDeLaVenta', () => {
    it('devuelve el nombre sin espacios sobrantes cuando la venta es un crédito financiado', () => {
      // Arrange
      const entidad = '  Banco Unión  ';
      // Act
      const guardada = entidadFinancieraDeLaVenta('CREDITO_BANCARIO', entidad);
      // Assert
      expect(guardada).toBe('Banco Unión');
    });

    it('acepta un nombre de un solo carácter (límite)', () => {
      // Arrange
      const entidad = 'X';
      // Act
      const guardada = entidadFinancieraDeLaVenta('CREDITO_BANCARIO', entidad);
      // Assert
      expect(guardada).toBe('X');
    });

    it.each([
      ['no se envía', undefined],
      ['viene vacía', ''],
      ['tiene solo espacios', '   '],
    ] as const)('lanza ENTIDAD_FINANCIERA_REQUERIDA cuando en un crédito financiado la entidad %s', (_caso, entidad) => {
      // Arrange
      const modalidad = 'CREDITO_BANCARIO' as const;
      // Act + Assert
      expect(() => entidadFinancieraDeLaVenta(modalidad, entidad)).toThrow(
        expect.objectContaining({ codigo: 'ENTIDAD_FINANCIERA_REQUERIDA' }),
      );
    });

    it.each(['CONTADO', 'FINANCIADO'] as const)('devuelve vacío aunque se envíe una entidad cuando la modalidad es %s', (modalidad) => {
      // Arrange
      const entidad = 'Banco Unión';
      // Act
      const guardada = entidadFinancieraDeLaVenta(modalidad, entidad);
      // Assert
      expect(guardada).toBe('');
    });
  });
});
