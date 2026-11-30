// Consigna §14 y docs/DECISIONES.md §20: E2E 09 - Configuración de los valores clave del negocio.
import { expect, test } from '@playwright/test';
import { esperarRespuestaApi } from '../apoyo/api';
import { seleccionarLote } from '../apoyo/mapa';
import { abrirProyecto, iniciarSesionComo, reiniciarDatos, tokenApi } from '../apoyo/sesion';

test.describe('E2E 09 · Configuración del administrador', () => {
  test.beforeEach(async ({ request }) => {
    await reiniciarDatos(request);
  });

  test('el administrador cambia el anticipo mínimo y el valor queda guardado', async ({ page }) => {
    // Arrange
    await iniciarSesionComo(page, 'admin');
    await page.getByTestId('menu-configuracion').click();
    await expect(page.getByTestId('configuracion-porcentaje-minimo-anticipo')).toHaveValue('10'); // valor por defecto
    // Act
    await page.getByTestId('configuracion-porcentaje-minimo-anticipo').fill('20');
    await page.getByTestId('configuracion-guardar').click();
    // Assert
    await expect(page.getByTestId('aviso-exito').filter({ hasText: 'configuración' })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('configuracion-porcentaje-minimo-anticipo')).toHaveValue('20');
  });

  test('con un anticipo mínimo del 20 %, el formulario lo propone y la API rechaza un anticipo del 10 %', async ({
    page,
    request,
  }) => {
    // Arrange: el administrador fijó el 20 % (por la API, para no repetir el caso anterior)
    const token = await tokenApi(request, 'admin');
    const cambio = await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${token}` },
      data: { porcentajeMinimoAnticipo: 20 },
    });
    expect(cambio.ok()).toBeTruthy();
    await iniciarSesionComo(page, 'asesor');
    await abrirProyecto(page);
    await seleccionarLote(page, 'C-02'); // vale Bs 60.000: con el 20 %, el mínimo es Bs 12.000
    await page.getByTestId('accion-reservar').click();
    await expect(page.getByTestId('reserva-anticipo')).toHaveValue('12000');
    await page.getByTestId('reserva-cliente').selectOption({ label: 'Ana Lucía Rojas (5512893)' });
    await page.getByTestId('reserva-anticipo').fill('6000'); // alcanzaba con el 10 %, no con el 20 %
    // Act
    const respuesta = esperarRespuestaApi(page, 'POST', '/api/reservas');
    await page.getByTestId('reserva-confirmar').click();
    // Assert
    expect(await respuesta).toEqual({ estado: 422, codigo: 'ANTICIPO_INSUFICIENTE' });
    await expect(page.getByTestId('reserva-error')).toBeVisible();
    await expect(page.getByTestId('poligono-C-02')).toHaveAttribute('data-estado', 'DISPONIBLE');
  });

  test('el asesor no ve la configuración en el menú ni puede abrirla', async ({ page }) => {
    // Arrange
    await iniciarSesionComo(page, 'asesor');
    // Act
    await page.goto('/configuracion');
    // Assert
    await expect(page.getByTestId('acceso-denegado')).toBeVisible();
    await expect(page.getByTestId('menu-configuracion')).toHaveCount(0);
  });
});
