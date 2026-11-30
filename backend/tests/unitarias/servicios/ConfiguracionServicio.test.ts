// Consigna §12 y docs/DECISIONES.md §20: el administrador cambia los valores clave del negocio.
import { describe, expect, it, vi } from 'vitest';
import { CONFIGURACION_FIJA, ConfiguracionServicio } from '../../../src/aplicacion/servicios/ConfiguracionServicio';
import { CONFIGURACION_POR_DEFECTO } from '../../../src/dominio/configuracion';
import { HOY, relojEnHoy, unidadDeTrabajoFalsa, usuarioAdmin } from '../../apoyo/dobles';

/** Repositorio de configuración simulado con lo que ya estaba guardado. */
const repositorio = (guardados: Record<string, number> = {}) => ({
  obtener: vi.fn().mockResolvedValue(guardados),
  guardar: vi.fn().mockResolvedValue(undefined),
});

describe('ConfiguracionServicio', () => {
  describe('obtener', () => {
    it('devuelve los valores por defecto cuando no hay nada guardado', async () => {
      // Arrange
      const configuracion = repositorio();
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      // Act
      const vigente = await servicio.obtener();
      // Assert
      expect(vigente).toEqual(CONFIGURACION_POR_DEFECTO);
    });

    it('devuelve el valor guardado y el resto por defecto cuando el administrador cambió uno', async () => {
      // Arrange
      const configuracion = repositorio({ porcentajeMinimoAnticipo: 20 });
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      // Act
      const vigente = await servicio.obtener();
      // Assert
      expect(vigente).toEqual({ ...CONFIGURACION_POR_DEFECTO, porcentajeMinimoAnticipo: 20 });
    });
  });

  describe('actualizar', () => {
    it('guarda solo los valores cambiados con el administrador y la fecha, y devuelve la configuración nueva', async () => {
      // Arrange
      const configuracion = repositorio({ porcentajeMinimoAnticipo: 20 });
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      const cambios = { maximoCuotas: 60 };
      // Act
      const nueva = await servicio.actualizar(cambios, usuarioAdmin);
      // Assert
      expect(configuracion.guardar).toHaveBeenCalledWith(cambios, usuarioAdmin.id, HOY);
      expect(nueva).toEqual({ ...CONFIGURACION_POR_DEFECTO, porcentajeMinimoAnticipo: 20, maximoCuotas: 60 });
    });

    it('lanza CONFIGURACION_INVALIDA y no guarda nada cuando un valor está fuera de rango', async () => {
      // Arrange
      const configuracion = repositorio();
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      // Act + Assert
      await expect(servicio.actualizar({ porcentajeMinimoAnticipo: 100 }, usuarioAdmin)).rejects.toMatchObject({
        codigo: 'CONFIGURACION_INVALIDA',
      });
      expect(configuracion.guardar).not.toHaveBeenCalled();
    });

    it('valida el cambio junto con lo guardado cuando el cambio solo trae una clave', async () => {
      // Arrange
      const configuracion = repositorio({ maximoCuotas: 12 });
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      // Act
      const nueva = await servicio.actualizar({ diasReservaSugeridos: 365 }, usuarioAdmin);
      // Assert
      expect(nueva).toEqual({ ...CONFIGURACION_POR_DEFECTO, maximoCuotas: 12, diasReservaSugeridos: 365 });
    });

    it('guarda los porcentajes de comisión de las cuatro condiciones de pago', async () => {
      // Arrange
      const configuracion = repositorio();
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      const cambios = {
        comisionContado: 3.5,
        comisionCuotas: 2.25,
        comisionCredito: 1.5,
        comisionReserva: 10,
      };
      // Act
      const nueva = await servicio.actualizar(cambios, usuarioAdmin);
      // Assert
      expect(configuracion.guardar).toHaveBeenCalledWith(cambios, usuarioAdmin.id, HOY);
      expect(nueva).toMatchObject(cambios);
    });

    it('rechaza con CONFIGURACION_INVALIDA sin guardar cuando un porcentaje de comisión es negativo o supera 100', async () => {
      // Arrange
      const configuracion = repositorio();
      const servicio = new ConfiguracionServicio(unidadDeTrabajoFalsa({ configuracion }), relojEnHoy());
      // Act + Assert
      await expect(servicio.actualizar({ comisionCredito: 101 }, usuarioAdmin)).rejects.toMatchObject({
        codigo: 'CONFIGURACION_INVALIDA',
      });
      await expect(servicio.actualizar({ comisionReserva: -1 }, usuarioAdmin)).rejects.toMatchObject({
        codigo: 'CONFIGURACION_INVALIDA',
      });
      expect(configuracion.guardar).not.toHaveBeenCalled();
    });
  });

  describe('CONFIGURACION_FIJA', () => {
    it('devuelve una copia de los valores por defecto cuando a un servicio no se le inyecta la configuración', async () => {
      // Arrange
      const fuente = CONFIGURACION_FIJA;
      // Act
      const vigente = await fuente.obtener();
      // Assert
      expect(vigente).toEqual(CONFIGURACION_POR_DEFECTO);
      expect(vigente).not.toBe(CONFIGURACION_POR_DEFECTO);
    });
  });
});
