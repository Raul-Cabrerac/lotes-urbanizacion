// Consigna §9 y docs/DECISIONES.md §24: comisiones de los asesores; el administrador ve todas y el asesor solo las suyas.
import { describe, expect, it, vi } from 'vitest';
import { ComisionServicio } from '../../../src/aplicacion/servicios/ComisionServicio';
import { HOY, relojEnHoy, unidadDeTrabajoFalsa, usuarioAdmin, usuarioAsesor } from '../../apoyo/dobles';

const lote = (codigo: string) => ({ id: 1, codigo, proyecto: { id: 1, nombre: 'Los Jardines' } });
const cliente = { id: 7, nombreCompleto: 'María Fernanda Suárez', documento: '4859632', telefono: '' };
const laura = { id: usuarioAsesor.id, nombre: usuarioAsesor.nombre };

/** Venta con un plan de dos cuotas (inicial + resto) y los pagos indicados. */
const ventaVista = (cambios: Record<string, unknown> = {}, pagado = 0) => ({
  id: 30,
  modalidad: 'CONTADO',
  estado: 'VIGENTE',
  precioPactado: 78000,
  porcentajeComision: 3,
  entidadFinanciera: '',
  fecha: new Date('2026-03-10T10:00:00'),
  asesor: laura,
  lote: lote('A-01'),
  cliente,
  cuotas: [{ id: 1, numero: 0, concepto: 'Pago al contado', monto: 78000, fechaVencimiento: '2026-03-10' }],
  pagos: pagado > 0 ? [{ cuotaId: 1, monto: pagado, estado: 'VALIDO' }] : [],
  ...cambios,
});

const reservaVista = (cambios: Record<string, unknown> = {}) => ({
  id: 5,
  anticipo: 7500,
  porcentajeComision: 10,
  fecha: new Date('2026-03-12T09:00:00'),
  asesor: laura,
  lote: lote('C-02'),
  cliente,
  ...cambios,
});

function armarServicio(ventas: unknown[], reservas: unknown[]) {
  const repos = {
    ventas: { listar: vi.fn().mockResolvedValue(ventas) },
    reservas: { listar: vi.fn().mockResolvedValue(reservas) },
  };
  return { servicio: new ComisionServicio(unidadDeTrabajoFalsa(repos), relojEnHoy()), repos };
}

const PRIMERA_PAGINA = { pagina: 1, porPagina: 10 };

describe('ComisionServicio', () => {
  describe('listarPagina', () => {
    it('arma una comisión por venta y por reserva, de la más nueva a la más vieja, con sus totales', async () => {
      // Arrange
      const { servicio } = armarServicio([ventaVista({}, 78000)], [reservaVista()]);
      // Act
      const pagina = await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(pagina.elementos.map((c) => [c.id, c.condicion, c.total, c.ganada, c.estado])).toEqual([
        ['reserva-5', 'RESERVA', 750, 750, 'GANADA'],
        ['venta-30', 'CONTADO', 2340, 2340, 'GANADA'],
      ]);
      expect(pagina.resumen).toEqual({ total: 3090, ganada: 3090, pendiente: 0 });
      expect(pagina.total).toBe(2);
    });

    it('calcula lo ganado en cuotas con lo cobrado hasta hoy, sin contar los pagos anulados', async () => {
      // Arrange
      const enCuotas = ventaVista({
        modalidad: 'FINANCIADO',
        precioPactado: 72000,
        porcentajeComision: 2,
        cuotas: [{ id: 1, numero: 0, concepto: 'Cuota inicial', monto: 72000, fechaVencimiento: '2026-03-10' }],
        pagos: [
          { cuotaId: 1, monto: 17000, estado: 'VALIDO' },
          { cuotaId: 1, monto: 5000, estado: 'ANULADO' },
        ],
      });
      const { servicio } = armarServicio([enCuotas], []);
      // Act
      const { elementos } = await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(elementos[0]).toMatchObject({ total: 1440, ganada: 340, pendiente: 1100, estado: 'PARCIAL' });
    });

    it('incluye la entidad del crédito financiado y deja la comisión PENDIENTE hasta el desembolso', async () => {
      // Arrange
      const credito = ventaVista(
        {
          modalidad: 'CREDITO_BANCARIO',
          precioPactado: 75000,
          porcentajeComision: 1.5,
          entidadFinanciera: 'Banco Unión',
          cuotas: [
            { id: 1, numero: 0, concepto: 'Cuota inicial', monto: 15000, fechaVencimiento: '2026-03-10' },
            { id: 2, numero: 1, concepto: 'Desembolso del crédito', monto: 60000, fechaVencimiento: '2026-04-10' },
          ],
        },
        15000,
      );
      const { servicio } = armarServicio([credito], []);
      // Act
      const { elementos } = await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(elementos[0]).toMatchObject({ entidadFinanciera: 'Banco Unión', total: 1125, ganada: 0, estado: 'PENDIENTE' });
    });

    it('no muestra las operaciones registradas sin comisión (0 %)', async () => {
      // Arrange
      const { servicio } = armarServicio([ventaVista({ porcentajeComision: 0 }, 78000)], [reservaVista({ porcentajeComision: 0 })]);
      // Act
      const pagina = await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(pagina.elementos).toEqual([]);
      expect(pagina.resumen).toEqual({ total: 0, ganada: 0, pendiente: 0 });
    });

    it('pide solo las ventas y reservas del asesor cuando consulta un asesor, aunque pida las de otro', async () => {
      // Arrange
      const { servicio, repos } = armarServicio([], []);
      // Act
      await servicio.listarPagina({ asesorId: 99, proyectoId: 1 }, PRIMERA_PAGINA, usuarioAsesor);
      // Assert
      expect(repos.ventas.listar).toHaveBeenCalledWith({ asesorId: usuarioAsesor.id, proyectoId: 1 });
      expect(repos.reservas.listar).toHaveBeenCalledWith({ asesorId: usuarioAsesor.id, proyectoId: 1 });
    });

    it('pide las de todos los asesores cuando consulta el administrador sin filtrar', async () => {
      // Arrange
      const { servicio, repos } = armarServicio([], []);
      // Act
      await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(repos.ventas.listar).toHaveBeenCalledWith({ asesorId: undefined, proyectoId: undefined });
    });

    it('no consulta las ventas cuando se filtra por RESERVA', async () => {
      // Arrange
      const { servicio, repos } = armarServicio([ventaVista({}, 78000)], [reservaVista()]);
      // Act
      const { elementos } = await servicio.listarPagina({ condicion: 'RESERVA' }, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(repos.ventas.listar).not.toHaveBeenCalled();
      expect(elementos.map((c) => c.id)).toEqual(['reserva-5']);
    });

    it('no consulta las reservas y deja solo la modalidad pedida cuando se filtra por una modalidad de venta', async () => {
      // Arrange
      const enCuotas = ventaVista({ id: 31, modalidad: 'FINANCIADO' }, 78000);
      const { servicio, repos } = armarServicio([ventaVista({}, 78000), enCuotas], [reservaVista()]);
      // Act
      const { elementos } = await servicio.listarPagina({ condicion: 'FINANCIADO' }, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(repos.reservas.listar).not.toHaveBeenCalled();
      expect(elementos.map((c) => c.id)).toEqual(['venta-31']);
    });

    it('devuelve la página pedida y los totales de todas las comisiones, no solo los de esa página', async () => {
      // Arrange
      const ventas = [30, 31, 32].map((id, i) => ventaVista({ id, fecha: new Date(HOY.getTime() - i * 1000) }, 78000));
      const { servicio } = armarServicio(ventas, []);
      // Act
      const pagina = await servicio.listarPagina({}, { pagina: 2, porPagina: 2 }, usuarioAdmin);
      // Assert
      expect(pagina.elementos.map((c) => c.id)).toEqual(['venta-32']);
      expect(pagina.totalPaginas).toBe(2);
      expect(pagina.resumen.total).toBe(7020);
    });

    it('marca como GANADA la comisión del crédito financiado cuando se registra el desembolso', async () => {
      // Arrange
      const creditoSaldado = ventaVista({
        modalidad: 'CREDITO_BANCARIO',
        precioPactado: 75000,
        porcentajeComision: 1.5,
        entidadFinanciera: 'Banco Unión',
        cuotas: [
          { id: 1, numero: 0, concepto: 'Cuota inicial', monto: 15000, fechaVencimiento: '2026-03-10' },
          { id: 2, numero: 1, concepto: 'Desembolso del crédito', monto: 60000, fechaVencimiento: '2026-04-10' },
        ],
        pagos: [
          { cuotaId: 1, monto: 15000, estado: 'VALIDO' },
          { cuotaId: 2, monto: 60000, estado: 'VALIDO' },
        ],
      });
      const { servicio } = armarServicio([creditoSaldado], []);
      // Act
      const { elementos, resumen } = await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(elementos[0]).toMatchObject({ total: 1125, ganada: 1125, pendiente: 0, estado: 'GANADA' });
      expect(resumen).toEqual({ total: 1125, ganada: 1125, pendiente: 0 });
    });

    it('marca como ANULADA la comisión de una venta anulada y la excluye de los totales', async () => {
      // Arrange
      const anulada = ventaVista({ id: 31, estado: 'ANULADA', precioPactado: 78000, porcentajeComision: 3 }, 78000);
      const vigente = ventaVista({ id: 32, estado: 'VIGENTE', precioPactado: 50000, porcentajeComision: 2 }, 50000);
      const { servicio } = armarServicio([anulada, vigente], []);
      // Act
      const { elementos, resumen } = await servicio.listarPagina({}, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(elementos.find((c) => c.id === 'venta-31')).toMatchObject({
        total: 2340,
        ganada: 0,
        pendiente: 0,
        estado: 'ANULADA',
      });
      expect(resumen).toEqual({ total: 1000, ganada: 1000, pendiente: 0 });
    });

    it('conserva la comisión ganada de reservas canceladas, vencidas o convertidas en venta', async () => {
      // Arrange
      const reservas = [
        reservaVista({ id: 5, estado: 'CANCELADA', anticipo: 7000, porcentajeComision: 10 }),
        reservaVista({ id: 6, estado: 'VENCIDA', anticipo: 6000, porcentajeComision: 10 }),
        reservaVista({ id: 7, estado: 'CONVERTIDA', anticipo: 8000, porcentajeComision: 10 }),
      ];
      const { servicio } = armarServicio([], reservas);
      // Act
      const { elementos, resumen } = await servicio.listarPagina({ condicion: 'RESERVA' }, PRIMERA_PAGINA, usuarioAdmin);
      // Assert
      expect(elementos).toHaveLength(3);
      expect(elementos.every((c) => c.estado === 'GANADA')).toBe(true);
      expect(resumen).toEqual({ total: 2100, ganada: 2100, pendiente: 0 });
    });
  });
});
