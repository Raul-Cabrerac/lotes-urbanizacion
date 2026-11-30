// Consigna §4 y docs/DECISIONES.md §23: exportar el proyecto a KML, el camino inverso de la importación.
import { describe, expect, it, vi } from 'vitest';
import {
  aLoteKml,
  ExportacionKmlServicio,
  nombreArchivoKml,
} from '../../../src/aplicacion/servicios/ExportacionKmlServicio';
import { ProyectoServicio } from '../../../src/aplicacion/servicios/ProyectoServicio';
import type { Lote } from '../../../src/dominio/tipos';
import { EscritorKmlXml } from '../../../src/infraestructura/kml/EscritorKmlXml';
import { GEOMETRIA_LOTE, unidadDeTrabajoFalsa, usuarioAdmin, usuarioAsesor } from '../../apoyo/dobles';

const lote = (cambios: Partial<Lote> = {}): Lote => ({
  id: 1,
  proyectoId: 1,
  codigo: 'A-01',
  manzano: 'A',
  etapa: 'Etapa 1',
  superficieM2: 360,
  dimensiones: '12 x 30 m',
  precio: 78000,
  estado: 'DISPONIBLE',
  geometria: GEOMETRIA_LOTE,
  creadoEn: new Date('2026-03-01T12:00:00'),
  actualizadoEn: new Date('2026-03-01T12:00:00'),
  ...cambios,
});

const proyecto = (estado: 'BORRADOR' | 'PUBLICADO') => ({
  id: 1,
  nombre: 'Urbanización Los Jardines del Urubó',
  descripcion: 'Áreas verdes',
  ubicacion: 'Urubó',
  estado,
  limite: GEOMETRIA_LOTE,
  creadoEn: new Date('2026-03-01T12:00:00'),
  actualizadoEn: new Date('2026-03-01T12:00:00'),
});

/** Servicio con el proyecto y los lotes simulados, y un escritor que solo registra lo que recibe. */
function armarServicio(estadoProyecto: 'BORRADOR' | 'PUBLICADO', lotes: Lote[]) {
  const repos = {
    proyectos: { buscarPorId: vi.fn().mockResolvedValue(proyecto(estadoProyecto)) },
    lotes: { listarPorProyecto: vi.fn().mockResolvedValue(lotes) },
  };
  const uow = unidadDeTrabajoFalsa(repos);
  const escritor = { escribir: vi.fn().mockReturnValue('<kml/>') };
  return { servicio: new ExportacionKmlServicio(uow, new ProyectoServicio(uow), escritor), escritor };
}

describe('ExportacionKmlServicio', () => {
  describe('exportar', () => {
    it('escribe el perímetro y todos los lotes del proyecto y propone el nombre del archivo', async () => {
      // Arrange
      const lotes = [lote(), lote({ id: 2, codigo: 'A-02', estado: 'VENDIDO' })];
      const { servicio, escritor } = armarServicio('PUBLICADO', lotes);
      // Act
      const archivo = await servicio.exportar(1, usuarioAsesor);
      // Assert
      expect(escritor.escribir).toHaveBeenCalledWith({
        nombre: 'Urbanización Los Jardines del Urubó',
        descripcion: 'Áreas verdes',
        limite: GEOMETRIA_LOTE,
        lotes: lotes.map(aLoteKml),
      });
      expect(archivo).toEqual({ nombreArchivo: 'urbanizacion-los-jardines-del-urubo.kml', contenido: '<kml/>' });
    });

    it('exporta un proyecto sin lotes con solo su perímetro cuando el administrador lo pide (límite)', async () => {
      // Arrange
      const { servicio, escritor } = armarServicio('BORRADOR', []);
      // Act
      await servicio.exportar(1, usuarioAdmin);
      // Assert
      expect(escritor.escribir).toHaveBeenCalledWith(expect.objectContaining({ lotes: [], limite: GEOMETRIA_LOTE }));
    });

    it('lanza NO_ENCONTRADO y no escribe nada cuando un asesor pide un proyecto en BORRADOR', async () => {
      // Arrange
      const { servicio, escritor } = armarServicio('BORRADOR', [lote()]);
      // Act + Assert
      await expect(servicio.exportar(1, usuarioAsesor)).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      expect(escritor.escribir).not.toHaveBeenCalled();
    });

    it('lanza NO_ENCONTRADO y no escribe nada cuando el proyecto no existe', async () => {
      // Arrange
      const repos = {
        proyectos: { buscarPorId: vi.fn().mockResolvedValue(null) },
        lotes: { listarPorProyecto: vi.fn() },
      };
      const uow = unidadDeTrabajoFalsa(repos);
      const escritor = { escribir: vi.fn() };
      const servicio = new ExportacionKmlServicio(uow, new ProyectoServicio(uow), escritor);
      // Act + Assert
      await expect(servicio.exportar(999, usuarioAdmin)).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      expect(repos.lotes.listarPorProyecto).not.toHaveBeenCalled();
      expect(escritor.escribir).not.toHaveBeenCalled();
    });

    it('exporta correctamente un proyecto sin perímetro (limite null) y sin lotes', async () => {
      // Arrange
      const sinLimite = { ...proyecto('PUBLICADO'), limite: null, descripcion: '' };
      const repos = {
        proyectos: { buscarPorId: vi.fn().mockResolvedValue(sinLimite) },
        lotes: { listarPorProyecto: vi.fn().mockResolvedValue([]) },
      };
      const uow = unidadDeTrabajoFalsa(repos);
      const servicio = new ExportacionKmlServicio(uow, new ProyectoServicio(uow), new EscritorKmlXml());
      // Act
      const archivo = await servicio.exportar(1, usuarioAsesor);
      // Assert
      expect(archivo.contenido).toContain('xmlns="http://www.opengis.net/kml/2.2"');
      expect(archivo.contenido).not.toContain('tipo=limite');
      expect(archivo.contenido).not.toContain('<Placemark>');
    });

    it('genera KML 2.2 válido con los colores actuales, escapa XML y tolera geometría incompleta', async () => {
      // Arrange
      const proyectoEspecial = {
        ...proyecto('PUBLICADO'),
        nombre: 'Urb. "Sol & Luna" <Norte>',
        descripcion: 'Fase 1 & 2',
      };
      const lotes = [
        lote({ codigo: 'A-01', estado: 'DISPONIBLE' }),
        lote({
          id: 2,
          codigo: 'A-02',
          estado: 'RESERVADO',
          geometria: { type: 'Polygon', coordinates: [] },
        }),
      ];
      const repos = {
        proyectos: { buscarPorId: vi.fn().mockResolvedValue(proyectoEspecial) },
        lotes: { listarPorProyecto: vi.fn().mockResolvedValue(lotes) },
      };
      const uow = unidadDeTrabajoFalsa(repos);
      const servicio = new ExportacionKmlServicio(uow, new ProyectoServicio(uow), new EscritorKmlXml());
      // Act
      const archivo = await servicio.exportar(1, usuarioAsesor);
      // Assert
      expect(archivo.contenido).toContain('<name>Urb. &quot;Sol &amp; Luna&quot; &lt;Norte&gt;</name>');
      expect(archivo.contenido).toContain('<color>ff5ec522</color>');
      expect(archivo.contenido).toContain('<color>995ec522</color>');
      expect(archivo.contenido).toContain('<color>ff08b3ea</color>');
      expect(archivo.contenido).toContain('<color>ff4444ef</color>');
      expect(archivo.contenido).toContain('<color>ffafa39c</color>');
      expect(archivo.contenido).toContain('<styleUrl>#estado-DISPONIBLE</styleUrl>');
      expect(archivo.contenido).toContain('<Polygon><outerBoundaryIs><LinearRing><coordinates>');
      expect(archivo.contenido).toContain('<name>A-02</name>');
    });
  });

  describe('aLoteKml', () => {
    it('escribe los datos comerciales con las claves que lee la importación', () => {
      // Arrange
      const reservado = lote({ estado: 'RESERVADO', precio: 62000.5 });
      // Act
      const kml = aLoteKml(reservado);
      // Assert
      expect(kml).toEqual({
        codigo: 'A-01',
        estado: 'RESERVADO',
        propiedades: {
          codigo: 'A-01',
          manzano: 'A',
          etapa: 'Etapa 1',
          precio: '62000.5',
          superficie: '360',
          dimensiones: '12 x 30 m',
          estado: 'RESERVADO',
        },
        geometria: GEOMETRIA_LOTE,
      });
    });

    it('omite el precio cuando el lote no tiene precio (0), para que al importar se use el precio por defecto', () => {
      // Arrange
      const sinPrecio = lote({ precio: 0 });
      // Act
      const { propiedades } = aLoteKml(sinPrecio);
      // Assert
      expect(propiedades).not.toHaveProperty('precio');
    });

    it('escribe un precio de 1 centavo (el mínimo con precio)', () => {
      // Arrange
      const unCentavo = lote({ precio: 0.01 });
      // Act
      const { propiedades } = aLoteKml(unCentavo);
      // Assert
      expect(propiedades.precio).toBe('0.01');
    });

    it('omite manzano, etapa, superficie y dimensiones cuando están vacíos', () => {
      // Arrange
      const sinDatos = lote({ manzano: '', etapa: '', superficieM2: 0, dimensiones: '' });
      // Act
      const { propiedades } = aLoteKml(sinDatos);
      // Assert
      expect(propiedades).toEqual({ codigo: 'A-01', precio: '78000', estado: 'DISPONIBLE' });
    });
  });

  describe('nombreArchivoKml', () => {
    it.each([
      ['quita tildes, espacios y mayúsculas', 'Urbanización Los Jardines del Urubó', 'urbanizacion-los-jardines-del-urubo.kml'],
      ['une los signos en un guion', 'Condominio "Las Palmeras" (Etapa 2)', 'condominio-las-palmeras-etapa-2.kml'],
      ['conserva la eñe como n', 'Año Nuevo', 'ano-nuevo.kml'],
    ] as const)('devuelve un nombre de archivo que %s', (_caso, nombre, esperado) => {
      // Arrange
      const datos = { id: 7, nombre };
      // Act
      const archivo = nombreArchivoKml(datos);
      // Assert
      expect(archivo).toBe(esperado);
    });

    it('usa proyecto-<id> cuando el nombre no tiene letras ni números', () => {
      // Arrange
      const sinLetras = { id: 7, nombre: '¿?¡!' };
      // Act
      const archivo = nombreArchivoKml(sinLetras);
      // Assert
      expect(archivo).toBe('proyecto-7.kml');
    });
  });
});
