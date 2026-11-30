// Consigna §10 y docs/DECISIONES.md §21: E2E 10 - Lista de lotes paginada y búsqueda de clientes en la API.
import { expect, test } from '@playwright/test';
import { seleccionarLote } from '../apoyo/mapa';
import { abrirProyecto, iniciarSesionComo, reiniciarDatos } from '../apoyo/sesion';

test.describe('E2E 10 · Lista de lotes paginada y búsqueda de clientes', () => {
  test.beforeEach(async ({ page, request }) => {
    await reiniciarDatos(request);
    await iniciarSesionComo(page, 'asesor');
    await abrirProyecto(page); // Los Jardines del Urubó: 22 lotes
  });

  test('con 5 lotes por página, elegir en el mapa un lote de otra página lleva la lista a esa página', async ({ page }) => {
    // Arrange
    await expect(page.getByTestId('paginacion-total')).toContainText('1–22 de 22'); // 50 por página: entran todos
    await page.getByTestId('paginacion-por-pagina').selectOption('5');
    await expect(page.getByTestId('paginacion-pagina')).toContainText('Página 1 de 5');
    await expect(page.getByTestId('item-lote-C-02')).toHaveCount(0); // C-02 está en la página 4
    // Act
    await seleccionarLote(page, 'C-02'); // clic sobre el lote en el mapa
    // Assert
    await expect(page.getByTestId('paginacion-pagina')).toContainText('Página 4 de 5');
    await expect(page.getByTestId('item-lote-C-02')).toHaveAttribute('aria-current', 'true');
  });

  test('al cambiar un filtro, la lista de lotes vuelve a la página 1', async ({ page }) => {
    // Arrange
    await page.getByTestId('paginacion-por-pagina').selectOption('5');
    await page.getByTestId('paginacion-siguiente').click();
    await page.getByTestId('paginacion-siguiente').click();
    await expect(page.getByTestId('paginacion-pagina')).toContainText('Página 3 de 5');
    // Act
    await page.getByTestId('filtro-manzano').selectOption('C'); // 6 lotes: C-01 a C-06
    // Assert
    await expect(page.getByTestId('paginacion-pagina')).toContainText('Página 1 de 2');
    await expect(page.getByTestId('item-lote-C-01')).toBeVisible();
    await expect(page.getByTestId('item-lote-C-06')).toHaveCount(0); // queda en la página 2
  });

  test('el asesor busca al cliente por su documento, la API lo encuentra y la reserva queda a su nombre', async ({
    page,
  }) => {
    // Arrange
    await seleccionarLote(page, 'C-02');
    await page.getByTestId('accion-reservar').click();
    const busquedaEnLaApi = page.waitForRequest(
      (r) => new URL(r.url()).pathname === '/api/clientes' && new URL(r.url()).searchParams.get('q') === '5512893',
    );
    // Act
    await page.getByTestId('reserva-cliente-buscar').fill('5512893');
    await busquedaEnLaApi;
    await expect(page.getByTestId('reserva-cliente-total')).toContainText('1 cliente');
    await page.getByTestId('reserva-cliente').selectOption({ label: 'Ana Lucía Rojas (5512893)' });
    await page.getByTestId('reserva-confirmar').click();
    // Assert
    await expect(page.getByTestId('poligono-C-02')).toHaveAttribute('data-estado', 'RESERVADO');
    await expect(page.getByTestId('detalle-reserva')).toContainText('Ana Lucía Rojas');
  });
});
