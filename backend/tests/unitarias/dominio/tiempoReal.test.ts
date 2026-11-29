// Consigna §7 y docs/DECISIONES.md §22: los cambios de un usuario se avisan en vivo a los demás.
import { describe, expect, it } from 'vitest';
import { leerTokenDeAutenticacion, recursoCambiado } from '../../../src/dominio/tiempoReal';

describe('tiempoReal', () => {
  describe('recursoCambiado', () => {
    it.each([
      ['reservar un lote', 'POST', '/api/reservas', 201, 'reservas'],
      ['vender un lote', 'POST', '/api/ventas', 201, 'ventas'],
      ['bloquear un lote', 'PATCH', '/api/lotes/7/estado', 200, 'lotes'],
      ['eliminar un lote', 'DELETE', '/api/lotes/7', 204, 'lotes'],
      ['anular un pago', 'POST', '/api/pagos/3/anular', 200, 'pagos'],
      ['cambiar la configuración', 'PUT', '/api/configuracion', 200, 'configuracion'],
      ['importar un KML (sobre el proyecto)', 'POST', '/api/proyectos/1/lotes/importar-kml', 201, 'proyectos'],
    ] as const)('devuelve el recurso cuando la petición es %s y sale bien', (_caso, metodo, ruta, estado, esperado) => {
      // Arrange
      const peticion = { metodo, ruta, estado };
      // Act
      const recurso = recursoCambiado(peticion.metodo, peticion.ruta, peticion.estado);
      // Assert
      expect(recurso).toBe(esperado);
    });

    it.each([
      ['una consulta (GET)', 'GET', '/api/lotes/7', 200],
      ['una reserva rechazada con 409', 'POST', '/api/reservas', 409],
      ['un pago rechazado con 422', 'POST', '/api/ventas/1/pagos', 422],
      ['un error interno (500)', 'POST', '/api/ventas', 500],
      ['la vista previa del plan de pagos', 'POST', '/api/ventas/simular-plan', 200],
      ['el análisis de una geometría', 'POST', '/api/lotes/analizar-geometria', 200],
      ['el inicio de sesión', 'POST', '/api/auth/login', 200],
      ['una ruta fuera de /api', 'POST', '/reservas', 201],
    ] as const)('devuelve null cuando la petición es %s', (_caso, metodo, ruta, estado) => {
      // Arrange
      const peticion = { metodo, ruta, estado };
      // Act
      const recurso = recursoCambiado(peticion.metodo, peticion.ruta, peticion.estado);
      // Assert
      expect(recurso).toBeNull();
    });

    it.each([
      ['299, el último 2xx', 299, 'reservas'],
      ['300, el primero fuera de 2xx', 300, null],
      ['199, el anterior a 2xx', 199, null],
    ] as const)('decide por el estado HTTP en el límite: %s', (_caso, estado, esperado) => {
      // Arrange
      const estadoHttp = estado;
      // Act
      const recurso = recursoCambiado('POST', '/api/reservas', estadoHttp);
      // Assert
      expect(recurso).toBe(esperado);
    });

    it('ignora la consulta, la barra final y las minúsculas del método cuando identifica el recurso', () => {
      // Arrange
      const ruta = '/api/ventas/simular-plan/?origen=formulario';
      // Act
      const vistaPrevia = recursoCambiado('post', ruta, 200);
      const reserva = recursoCambiado('post', '/api/reservas/?x=1', 201);
      // Assert
      expect(vistaPrevia).toBeNull();
      expect(reserva).toBe('reservas');
    });
  });

  describe('leerTokenDeAutenticacion', () => {
    it('devuelve el token cuando el mensaje es {"tipo":"autenticar","token":...}', () => {
      // Arrange
      const texto = JSON.stringify({ tipo: 'autenticar', token: 'abc.def.ghi' });
      // Act
      const token = leerTokenDeAutenticacion(texto);
      // Assert
      expect(token).toBe('abc.def.ghi');
    });

    it.each([
      ['no es JSON', 'hola'],
      ['es JSON pero no un objeto', '"abc.def.ghi"'],
      ['es null', 'null'],
      ['tiene otro tipo', JSON.stringify({ tipo: 'suscribir', token: 'abc' })],
      ['no trae token', JSON.stringify({ tipo: 'autenticar' })],
      ['trae un token vacío (límite)', JSON.stringify({ tipo: 'autenticar', token: '' })],
      ['trae un token que no es texto', JSON.stringify({ tipo: 'autenticar', token: 123 })],
    ] as const)('devuelve null cuando el mensaje %s', (_caso, texto) => {
      // Arrange
      const mensaje = texto;
      // Act
      const token = leerTokenDeAutenticacion(mensaje);
      // Assert
      expect(token).toBeNull();
    });
  });
});
