// Consigna §9 y docs/DECISIONES.md §24: E2E 13 - Crédito financiado por una entidad y comisiones del asesor según la condición de pago.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { seleccionarLote } from '../apoyo/mapa';
import { abrirProyecto, iniciarSesionComo, reiniciarDatos, tokenApi } from '../apoyo/sesion';

const ANA = '5512893'; // documento de Ana Lucía Rojas

interface VentaCreada {
  id: number;
  cuotas: { id: number; numero: number; montoPendiente: number }[];
}

/** El administrador fija los % de comisión por la API: lo mismo que guarda la pantalla «Configuración». */
async function fijarComisiones(request: APIRequestContext, comisiones: Record<string, number>) {
  const token = await tokenApi(request, 'admin');
  const respuesta = await request.put('/api/configuracion', { headers: { Authorization: `Bearer ${token}` }, data: comisiones });
  expect(respuesta.status()).toBe(200);
}

/** Lo que un asesor hace por la API con su sesión, sobre los lotes del proyecto 1: las mismas operaciones que los formularios. */
async function sesionApi(request: APIRequestContext, usuario: 'asesor' | 'asesor2') {
  const headers = { Authorization: `Bearer ${await tokenApi(request, usuario)}` };
  const buscarLote = async (codigo: string) => {
    const lotes = (await (await request.get(`/api/proyectos/1/lotes?q=${codigo}`, { headers })).json()) as {
      id: number;
      codigo: string;
      precio: number;
    }[];
    return lotes.find((l) => l.codigo === codigo);
  };
  const buscarCliente = async (documento: string) =>
    ((await (await request.get(`/api/clientes?q=${documento}`, { headers })).json()) as { id: number }[])[0]?.id;

  return {
    /** Reserva con el anticipo mínimo (10 % del precio). */
    async reservar(codigo: string, documento: string) {
      const lote = await buscarLote(codigo);
      const datos = { loteId: lote?.id, clienteId: await buscarCliente(documento), anticipo: (lote?.precio ?? 0) / 10 };
      const respuesta = await request.post('/api/reservas', { headers, data: datos });
      expect(respuesta.status()).toBe(201);
    },
    async vender(codigo: string, documento: string, condiciones: Record<string, unknown>): Promise<VentaCreada> {
      const lote = await buscarLote(codigo);
      const datos = { loteId: lote?.id, clienteId: await buscarCliente(documento), ...condiciones };
      const respuesta = await request.post('/api/ventas', { headers, data: datos });
      expect(respuesta.status()).toBe(201);
      return (await respuesta.json()) as VentaCreada;
    },
    /** Paga lo pendiente de la cuota. */
    async pagarCuota(venta: VentaCreada, numero: number) {
      const cuota = venta.cuotas.find((c) => c.numero === numero);
      const datos = { cuotaId: cuota?.id, monto: cuota?.montoPendiente };
      const respuesta = await request.post(`/api/ventas/${venta.id}/pagos`, { headers, data: datos });
      expect(respuesta.status()).toBe(201);
    },
  };
}

test.describe('E2E 13 · Crédito financiado y comisiones', () => {
  test.beforeEach(async ({ request }) => {
    await reiniciarDatos(request);
  });

  test('el asesor vende A-01 con crédito financiado y el saldo llega a 0 cuando se registra el desembolso del banco', async ({
    page,
  }) => {
    // Arrange: A-01 (Bs 78.000) con cuota inicial de Bs 15.600; el Banco Unión financia Bs 62.400
    await iniciarSesionComo(page, 'asesor');
    await abrirProyecto(page);
    await seleccionarLote(page, 'A-01');
    await page.getByTestId('accion-vender').click();
    await page.getByTestId('venta-cliente').selectOption({ label: `Ana Lucía Rojas (${ANA})` });
    await page.getByTestId('venta-credito').check();
    await page.getByTestId('venta-entidad-financiera').fill('Banco Unión');
    await page.getByTestId('venta-cuota-inicial').fill('15600');
    await expect(page.getByTestId('venta-desembolso')).toContainText('Bs 62.400');
    await page.getByTestId('venta-confirmar').click();
    await page.getByTestId('detalle-ver-venta').click();
    await expect(page.getByTestId('venta-modalidad')).toHaveText('Crédito financiado');
    await expect(page.getByTestId('venta-entidad-financiera')).toContainText('Banco Unión');
    await expect(page.getByTestId('cuota-0')).toHaveAttribute('data-estado', 'PAGADA'); // la inicial, al firmar
    await expect(page.getByTestId('cuota-1')).toContainText('Desembolso del crédito');
    await expect(page.getByTestId('venta-saldo')).toHaveText('Bs 62.400');
    // Act: llega el depósito del banco
    await page.getByTestId('pagar-cuota-1').click();
    await page.getByTestId('pago-confirmar').click();
    // Assert
    await expect(page.getByTestId('cuota-1')).toHaveAttribute('data-estado', 'PAGADA');
    await expect(page.getByTestId('venta-saldo')).toHaveText('Bs 0');
    await page.reload();
    await expect(page.getByTestId('venta-entidad-financiera')).toContainText('Banco Unión');
    await expect(page.getByTestId('venta-saldo')).toHaveText('Bs 0');
  });

  test('el asesor gana al firmar la comisión del contado y la de cuotas crece, en vivo, con cada cobro', async ({
    page,
    request,
  }) => {
    // Arrange: 3 % al contado y 2 % en cuotas. Laura vende A-01 al contado (Bs 78.000) y A-02 en cuotas
    // (Bs 72.000: inicial 12.000 + 12 cuotas de 5.000)
    await fijarComisiones(request, { comisionContado: 3, comisionCuotas: 2 });
    const laura = await sesionApi(request, 'asesor');
    await laura.vender('A-01', ANA, { modalidad: 'CONTADO' });
    const ventaA02 = await laura.vender('A-02', ANA, { modalidad: 'FINANCIADO', cuotaInicial: 12000, numeroCuotas: 12 });
    await iniciarSesionComo(page, 'asesor');
    await page.getByTestId('menu-comisiones').click();
    const filaA02 = page.getByTestId('fila-comision-venta-A-02');
    await expect(filaA02).toHaveAttribute('data-estado', 'PARCIAL');
    await expect(filaA02.getByTestId('comision-ganada')).toHaveText('Bs 240'); // 1.440 × 12.000 ÷ 72.000
    await expect(page.getByTestId('en-vivo')).toHaveAttribute('data-estado', 'conectado');
    // Act: se cobra la cuota 1
    await laura.pagarCuota(ventaA02, 1);
    // Assert: sin recargar
    await expect(filaA02.getByTestId('comision-ganada')).toHaveText('Bs 340'); // 1.440 × 17.000 ÷ 72.000
    await expect(filaA02.getByTestId('comision-pendiente')).toHaveText('Bs 1.100');
    const filaA01 = page.getByTestId('fila-comision-venta-A-01');
    await expect(filaA01).toHaveAttribute('data-estado', 'GANADA');
    await expect(filaA01.getByTestId('comision-ganada')).toHaveText('Bs 2.340');
    await expect(page.getByTestId('comisiones-ganada')).toHaveText('Bs 2.680');
  });

  test('el asesor solo ve sus comisiones: la reserva de otro asesor no aparece', async ({ page, request }) => {
    // Arrange: 10 % del anticipo por reserva. Laura reserva C-02 (anticipo Bs 6.000) y Carlos, A-02
    await fijarComisiones(request, { comisionReserva: 10 });
    await (await sesionApi(request, 'asesor')).reservar('C-02', ANA);
    await (await sesionApi(request, 'asesor2')).reservar('A-02', ANA);
    await iniciarSesionComo(page, 'asesor');
    // Act
    await page.getByTestId('menu-comisiones').click();
    // Assert
    const filaC02 = page.getByTestId('fila-comision-reserva-C-02');
    await expect(filaC02).toHaveAttribute('data-estado', 'GANADA');
    await expect(filaC02.getByTestId('comision-total')).toHaveText('Bs 600');
    await expect(page.getByTestId('fila-comision-reserva-A-02')).toHaveCount(0);
    await expect(page.getByTestId('comisiones-filtro-asesor')).toHaveCount(0);
    await expect(page.getByTestId('comisiones-total')).toHaveText('Bs 600');
  });

  test('el administrador ve las comisiones de todos los asesores y las filtra por asesor', async ({ page, request }) => {
    // Arrange: las mismas reservas, de Laura (C-02) y de Carlos (A-02, anticipo Bs 7.200)
    await fijarComisiones(request, { comisionReserva: 10 });
    await (await sesionApi(request, 'asesor')).reservar('C-02', ANA);
    await (await sesionApi(request, 'asesor2')).reservar('A-02', ANA);
    await iniciarSesionComo(page, 'admin');
    await page.getByTestId('menu-reportes').click(); // el administrador llega desde Reportes
    await page.getByTestId('reportes-ver-comisiones').click();
    await expect(page.getByTestId('fila-comision-reserva-C-02').getByTestId('comision-asesor')).toHaveText('Laura Vargas');
    await expect(page.getByTestId('fila-comision-reserva-A-02').getByTestId('comision-asesor')).toHaveText('Carlos Méndez');
    // Act
    await page.getByTestId('comisiones-filtro-asesor').selectOption({ label: 'Carlos Méndez' });
    // Assert
    await expect(page.getByTestId('fila-comision-reserva-C-02')).toHaveCount(0);
    await expect(page.getByTestId('fila-comision-reserva-A-02').getByTestId('comision-total')).toHaveText('Bs 720');
    await expect(page.getByTestId('comisiones-total')).toHaveText('Bs 720');
  });
});
