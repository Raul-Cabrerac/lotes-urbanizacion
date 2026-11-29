// Consigna §10 y docs/DECISIONES.md §19 y §21: paginación de los listados y de la lista de lotes del mapa.
import { describe, expect, it } from 'vitest';
import {
  armarPagina,
  calcularDesplazamiento,
  calcularTotalPaginas,
  paginaDelIndice,
  paginarEnMemoria,
} from '../../../src/dominio/paginacion';

/** Los 22 códigos del proyecto 1 de los datos demo, en el orden de la lista (etapa, manzano, código). */
const LOTES = [
  ...['A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06', 'A-07', 'A-08'],
  ...['B-01', 'B-02', 'B-03', 'B-04', 'B-05', 'B-06', 'B-07', 'B-08'],
  ...['C-01', 'C-02', 'C-03', 'C-04', 'C-05', 'C-06'],
];

describe('paginacion', () => {
  describe('calcularDesplazamiento', () => {
    it.each([
      ['la página 1', 1, 0],
      ['la página 3 de a 10', 3, 20],
    ] as const)('salta las filas anteriores cuando se pide %s', (_caso, pagina, esperado) => {
      // Arrange
      const paginacion = { pagina, porPagina: 10 };
      // Act
      const desplazamiento = calcularDesplazamiento(paginacion);
      // Assert
      expect(desplazamiento).toBe(esperado);
    });
  });

  describe('calcularTotalPaginas', () => {
    it.each([
      ['23 registros de a 10', 23, 3],
      ['20 registros de a 10 (justo)', 20, 2],
      ['21 registros de a 10 (uno de más)', 21, 3],
      ['ningún registro', 0, 1],
    ] as const)('devuelve las páginas necesarias cuando hay %s', (_caso, total, esperado) => {
      // Arrange
      const porPagina = 10;
      // Act
      const paginas = calcularTotalPaginas(total, porPagina);
      // Assert
      expect(paginas).toBe(esperado);
    });
  });

  describe('armarPagina', () => {
    it('arma la página con su total y su cantidad de páginas cuando recibe los elementos recortados', () => {
      // Arrange
      const elementos = ['B-03', 'B-04'];
      // Act
      const pagina = armarPagina(elementos, 23, { pagina: 2, porPagina: 10 });
      // Assert
      expect(pagina).toEqual({ elementos, pagina: 2, porPagina: 10, total: 23, totalPaginas: 3 });
    });
  });

  describe('paginarEnMemoria', () => {
    it('devuelve todos los lotes en una sola página cuando entran en los 50 por página', () => {
      // Arrange
      const paginacion = { pagina: 1, porPagina: 50 };
      // Act
      const pagina = paginarEnMemoria(LOTES, paginacion);
      // Assert
      expect(pagina).toEqual({ elementos: LOTES, pagina: 1, porPagina: 50, total: 22, totalPaginas: 1 });
    });

    it('devuelve los lotes de la página pedida cuando se piden de a 5', () => {
      // Arrange
      const paginacion = { pagina: 4, porPagina: 5 };
      // Act
      const pagina = paginarEnMemoria(LOTES, paginacion);
      // Assert
      expect(pagina.elementos).toEqual(['B-08', 'C-01', 'C-02', 'C-03', 'C-04']);
      expect(pagina.totalPaginas).toBe(5);
    });

    it('devuelve solo los lotes que quedan cuando se pide la última página (límite)', () => {
      // Arrange
      const paginacion = { pagina: 5, porPagina: 5 };
      // Act
      const pagina = paginarEnMemoria(LOTES, paginacion);
      // Assert
      expect(pagina.elementos).toEqual(['C-05', 'C-06']);
    });

    it('devuelve la última página cuando la pedida ya no existe porque la lista se achicó', () => {
      // Arrange
      const quedan = LOTES.slice(0, 7); // un filtro dejó 7 lotes: 2 páginas de a 5
      // Act
      const pagina = paginarEnMemoria(quedan, { pagina: 4, porPagina: 5 });
      // Assert
      expect(pagina).toEqual({ elementos: ['A-06', 'A-07'], pagina: 2, porPagina: 5, total: 7, totalPaginas: 2 });
    });

    it('devuelve la página 1 vacía cuando ningún lote coincide con los filtros', () => {
      // Arrange
      const ninguno: string[] = [];
      // Act
      const pagina = paginarEnMemoria(ninguno, { pagina: 3, porPagina: 50 });
      // Assert
      expect(pagina).toEqual({ elementos: [], pagina: 1, porPagina: 50, total: 0, totalPaginas: 1 });
    });

    it('devuelve la página 1 cuando se pide una página menor a 1', () => {
      // Arrange
      const paginacion = { pagina: 0, porPagina: 5 };
      // Act
      const pagina = paginarEnMemoria(LOTES, paginacion);
      // Assert
      expect(pagina.pagina).toBe(1);
      expect(pagina.elementos).toEqual(['A-01', 'A-02', 'A-03', 'A-04', 'A-05']);
    });
  });

  describe('paginaDelIndice', () => {
    it.each([
      ['el primer lote (posición 0)', 0, 1],
      ['el último de la página 1 (posición 4)', 4, 1],
      ['el primero de la página 2 (posición 5)', 5, 2],
      ['C-02 (posición 17)', 17, 4],
    ] as const)('devuelve la página del lote cuando se busca %s de a 5', (_caso, indice, esperada) => {
      // Arrange
      const porPagina = 5;
      // Act
      const pagina = paginaDelIndice(indice, porPagina);
      // Assert
      expect(pagina).toBe(esperada);
    });
  });
});
