// Consigna §4 y docs/DECISIONES.md §23: E2E 12 - Exportar el proyecto a KML (Google Earth) y volver a importarlo.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { abrirProyecto, iniciarSesionComo, reiniciarDatos } from '../apoyo/sesion';

/** Pulsa «Exportar KML» y devuelve el archivo descargado: su nombre y su texto. */
async function exportarKml(page: Page): Promise<{ nombre: string; texto: string }> {
  const descarga = page.waitForEvent('download');
  await page.getByTestId('exportar-kml').click();
  const archivo = await descarga;
  return { nombre: archivo.suggestedFilename(), texto: await readFile(await archivo.path(), 'utf-8') };
}

test.describe('E2E 12 · Exportar KML', () => {
  test.beforeEach(async ({ request }) => {
    await reiniciarDatos(request);
  });

  test('el asesor descarga el KML del proyecto con sus 22 lotes, su estado y el perímetro', async ({ page }) => {
    // Arrange
    await iniciarSesionComo(page, 'asesor');
    await abrirProyecto(page);
    // Act
    const { nombre, texto } = await exportarKml(page);
    // Assert
    expect(nombre).toBe('urbanizacion-los-jardines-del-urubo.kml');
    expect(texto.match(/<Placemark>/g)).toHaveLength(23); // 22 lotes + el perímetro
    expect(texto).toContain('<name>A-05</name>');
    expect(texto).toContain('<Data name="estado"><value>VENDIDO</value></Data>');
    expect(texto).toContain('<Data name="tipo"><value>limite</value></Data>');
    await expect(page.getByTestId('aviso-exito').filter({ hasText: nombre })).toBeVisible();
  });

  test('el KML exportado se importa en un proyecto nuevo: mismos lotes y precios, todos DISPONIBLES', async ({ page }) => {
    // Arrange: el administrador exporta Los Jardines del Urubó y crea un proyecto vacío
    await iniciarSesionComo(page, 'admin');
    await abrirProyecto(page);
    const { nombre, texto } = await exportarKml(page);
    await page.goto('/proyectos');
    await page.getByTestId('nuevo-proyecto').click();
    await page.getByTestId('proyecto-nombre').fill('Jardines del Urubó (copia)');
    await page.getByTestId('proyecto-ubicacion').fill('Urubó - Santa Cruz');
    await page.getByTestId('proyecto-guardar').click();
    // Act
    await page.getByTestId('importar-kml').click();
    await page.getByTestId('kml-archivo').setInputFiles({
      name: nombre,
      mimeType: 'application/vnd.google-earth.kml+xml',
      buffer: Buffer.from(texto, 'utf-8'),
    });
    await expect(page.getByTestId('kml-nombre')).toContainText(nombre);
    await page.getByTestId('kml-importar').click();
    // Assert
    await expect(page.getByTestId('proyecto-titulo')).toHaveText('Jardines del Urubó (copia)');
    await expect(page.getByTestId('contador-DISPONIBLE')).toContainText('22');
    await expect(page.getByTestId('item-lote-A-05')).toHaveAttribute('data-estado', 'DISPONIBLE'); // era VENDIDO
    await expect(page.getByTestId('item-lote-A-05')).toContainText('Bs 75.000'); // el precio viajó en el KML
    await page.reload();
    await expect(page.getByTestId('poligono-C-02')).toHaveAttribute('data-estado', 'DISPONIBLE');
  });
});
