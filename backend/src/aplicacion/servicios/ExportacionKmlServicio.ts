import type { Lote, Proyecto } from '../../dominio/tipos';
import type { EscritorKml, LoteKml, UnidadDeTrabajo, UsuarioActual } from '../puertos';
import type { ProyectoServicio } from './ProyectoServicio';

/** El archivo que se descarga: su nombre y su contenido. */
export interface ArchivoKml {
  nombreArchivo: string;
  contenido: string;
}

/**
 * Exportación de un proyecto a KML (docs/DECISIONES.md §23), el camino inverso de la importación
 * (consigna §4): el archivo se abre en Google Earth y se puede volver a importar en otro proyecto.
 * Cada lote lleva en ExtendedData las mismas claves que lee la importación, y el perímetro va con
 * tipo=limite.
 */
export class ExportacionKmlServicio {
  constructor(
    private readonly uow: UnidadDeTrabajo,
    private readonly proyectos: ProyectoServicio,
    private readonly escritor: EscritorKml,
  ) {}

  /** Un asesor solo exporta proyectos PUBLICADOS, los mismos que puede ver. */
  async exportar(proyectoId: number, usuario: UsuarioActual): Promise<ArchivoKml> {
    const proyecto = await this.proyectos.buscarVisible(proyectoId, usuario);
    const lotes = await this.uow.repos.lotes.listarPorProyecto(proyectoId);
    const contenido = this.escritor.escribir({
      nombre: proyecto.nombre,
      descripcion: proyecto.descripcion,
      limite: proyecto.limite,
      lotes: lotes.map(aLoteKml),
    });
    return { nombreArchivo: nombreArchivoKml(proyecto), contenido };
  }
}

/**
 * Los datos comerciales del lote, con las claves de la importación. Lo vacío no se escribe (al
 * importar se usa el valor por defecto del formulario), y tampoco un precio 0, que significa «sin
 * precio». El estado va como dato informativo: al importar, todo lote nuevo empieza DISPONIBLE.
 */
export function aLoteKml(lote: Lote): LoteKml {
  const propiedades: Record<string, string> = { codigo: lote.codigo };
  if (lote.manzano) propiedades.manzano = lote.manzano;
  if (lote.etapa) propiedades.etapa = lote.etapa;
  if (lote.precio > 0) propiedades.precio = String(lote.precio);
  if (lote.superficieM2 > 0) propiedades.superficie = String(lote.superficieM2);
  if (lote.dimensiones) propiedades.dimensiones = lote.dimensiones;
  propiedades.estado = lote.estado;
  return { codigo: lote.codigo, estado: lote.estado, propiedades, geometria: lote.geometria };
}

/** «Urbanización Los Jardines del Urubó» → «urbanizacion-los-jardines-del-urubo.kml». */
export function nombreArchivoKml(proyecto: Pick<Proyecto, 'id' | 'nombre'>): string {
  const base = proyecto.nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // quita tildes y diéresis
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || `proyecto-${proyecto.id}`}.kml`;
}
