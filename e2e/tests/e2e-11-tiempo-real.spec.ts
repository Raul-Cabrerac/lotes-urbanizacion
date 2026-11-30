// Consigna §7 y docs/DECISIONES.md §22: E2E 11 - Lo que hace un asesor aparece en vivo en la pantalla de los demás.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { seleccionarLote } from '../apoyo/mapa';
import { abrirProyecto, iniciarSesionComo, reiniciarDatos, tokenApi } from '../apoyo/sesion';

/**
 * El otro asesor (asesor2) reserva un lote del proyecto 1 desde su sesión, por la API: es la misma
 * operación que hace el formulario, sin un segundo navegador.
 */
async function otroAsesorReserva(request: APIRequestContext, codigo: string, documentoCliente: string) {
  const token = await tokenApi(request, 'asesor2');
  const headers = { Authorization: `Bearer ${token}` };
  const lotes = (await (await request.get(`/api/proyectos/1/lotes?q=${codigo}`, { headers })).json()) as {
    id: number;
    codigo: string;
    precio: number;
  }[];
  const clientes = (await (await request.get(`/api/clientes?q=${documentoCliente}`, { headers })).json()) as {
    id: number;
  }[];
  const lote = lotes.find((l) => l.codigo === codigo);
  const reserva = await request.post('/api/reservas', {
    headers,
    data: { loteId: lote?.id, clienteId: clientes[0]?.id, anticipo: (lote?.precio ?? 0) / 10 },
  });
  expect(reserva.status()).toBe(201);
}

test.describe('E2E 11 · Actualización en vivo', () => {
  test.beforeEach(async ({ page, request }) => {
    await reiniciarDatos(request);
    await iniciarSesionComo(page, 'asesor');
  });

  test('el mapa del asesor muestra, sin recargar, que otro asesor reservó el lote que está mirando', async ({
    page,
    request,
  }) => {
    // Arrange
    await abrirProyecto(page);
    await seleccionarLote(page, 'C-02');
    await expect(page.getByTestId('detalle-estado')).toHaveAttribute('data-estado', 'DISPONIBLE');
    await expect(page.getByTestId('en-vivo')).toHaveAttribute('data-estado', 'conectado');
    // Act
    await otroAsesorReserva(request, 'C-02', '5512893');
    // Assert: sin page.reload()
    await expect(page.getByTestId('poligono-C-02')).toHaveAttribute('data-estado', 'RESERVADO');
    await expect(page.getByTestId('detalle-estado')).toHaveAttribute('data-estado', 'RESERVADO');
    await expect(page.getByTestId('detalle-reserva')).toContainText('Ana Lucía Rojas');
    await expect(page.getByTestId('accion-reservar')).toHaveCount(0);
  });

  test('la lista de reservas muestra, sin recargar, la reserva que acaba de hacer otro asesor', async ({
    page,
    request,
  }) => {
    // Arrange
    await page.getByTestId('menu-reservas').click();
    await expect(page.getByTestId('tabla-reservas')).toBeVisible();
    await expect(page.getByTestId('fila-reserva-C-02')).toHaveCount(0);
    await expect(page.getByTestId('en-vivo')).toHaveAttribute('data-estado', 'conectado');
    // Act
    await otroAsesorReserva(request, 'C-02', '5512893');
    // Assert
    await expect(page.getByTestId('fila-reserva-C-02')).toBeVisible();
  });

  test('con el formulario de reserva abierto, el formulario sigue en pantalla y al cerrarlo el mapa se pone al día', async ({
    page,
    request,
  }) => {
    // Arrange
    await abrirProyecto(page);
    await seleccionarLote(page, 'C-02');
    await expect(page.getByTestId('en-vivo')).toHaveAttribute('data-estado', 'conectado');
    await page.getByTestId('accion-reservar').click();
    await otroAsesorReserva(request, 'C-02', '5512893');
    await expect(page.getByTestId('modal-reserva')).toBeVisible(); // el formulario sigue abierto
    // Act
    await page.getByTestId('reserva-cancelar').click();
    // Assert
    await expect(page.getByTestId('poligono-C-02')).toHaveAttribute('data-estado', 'RESERVADO');
    await expect(page.getByTestId('detalle-estado')).toHaveAttribute('data-estado', 'RESERVADO');
  });
});
