/**
 * Escritor de archivos KML (Google Earth), el inverso de LectorKmlXml (docs/DECISIONES.md §23).
 *
 * Escribe un <Placemark> por lote, con su código como nombre, sus datos en <ExtendedData> (las
 * claves que lee la importación) y un estilo por estado, con los colores del mapa de la aplicación.
 * El perímetro va como un <Placemark> más, con tipo=limite. Las coordenadas son "lng,lat,0".
 */
import type { PoligonoGeoJSON } from '../../dominio/geometria';
import type { EstadoLote } from '../../dominio/tipos';
import type { DocumentoKml, EscritorKml, LoteKml } from '../../aplicacion/puertos';

/** Colores del mapa (frontend/src/utilidades/estados.ts) en el formato de KML: aabbggrr. */
const COLOR_ESTADO: Record<EstadoLote, string> = {
  DISPONIBLE: '5ec522', // #22c55e
  RESERVADO: '08b3ea', // #eab308
  VENDIDO: '4444ef', // #ef4444
  BLOQUEADO: 'afa39c', // #9ca3af
};
/** Relleno semitransparente, borde opaco. */
const OPACIDAD_RELLENO = '99';
const OPACIDAD_BORDE = 'ff';

export class EscritorKmlXml implements EscritorKml {
  escribir(documento: DocumentoKml): string {
    const estilos = (Object.keys(COLOR_ESTADO) as EstadoLote[]).map(estilo);
    const limite = documento.limite ? [placemarkLimite(documento.limite)] : [];
    const descripcion = documento.descripcion ? [`<description>${escapar(documento.descripcion)}</description>`] : [];
    const lineas = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<kml xmlns="http://www.opengis.net/kml/2.2">',
      '<Document>',
      `<name>${escapar(documento.nombre)}</name>`,
      ...descripcion,
      ...estilos,
      estiloLimite(),
      ...limite,
      ...documento.lotes.map(placemarkLote),
      '</Document>',
      '</kml>',
    ];
    return `${lineas.join('\n')}\n`;
  }
}

function placemarkLote(lote: LoteKml): string {
  const xmlPoligono = poligono(lote.geometria);
  return [
    '<Placemark>',
    `<name>${escapar(lote.codigo)}</name>`,
    `<styleUrl>#estado-${lote.estado}</styleUrl>`,
    datosExtendidos(lote.propiedades),
    ...(xmlPoligono ? [xmlPoligono] : []),
    '</Placemark>',
  ].join('\n');
}

function placemarkLimite(limite: PoligonoGeoJSON): string {
  const xmlPoligono = poligono(limite);
  return [
    '<Placemark>',
    '<name>Límite del proyecto</name>',
    '<styleUrl>#limite</styleUrl>',
    datosExtendidos({ tipo: 'limite' }),
    ...(xmlPoligono ? [xmlPoligono] : []),
    '</Placemark>',
  ].join('\n');
}

function datosExtendidos(propiedades: Record<string, string>): string {
  const datos = Object.entries(propiedades).map(
    ([clave, valor]) => `<Data name="${escapar(clave)}"><value>${escapar(valor)}</value></Data>`,
  );
  return ['<ExtendedData>', ...datos, '</ExtendedData>'].join('\n');
}

/** Contorno exterior; cierra el anillo si el primer y último punto difieren. */
function poligono(geometria: PoligonoGeoJSON | null | undefined): string {
  const anillo = geometria?.coordinates?.[0];
  if (!Array.isArray(anillo) || anillo.length < 3) return '';
  const primero = anillo[0];
  const ultimo = anillo[anillo.length - 1];
  const cerrado =
    primero[0] === ultimo[0] && primero[1] === ultimo[1] ? anillo : [...anillo, primero];
  const coordenadas = cerrado.map(([lng, lat]) => `${lng},${lat},0`).join(' ');
  return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordenadas}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
}

function estilo(estado: EstadoLote): string {
  const color = COLOR_ESTADO[estado];
  return [
    `<Style id="estado-${estado}">`,
    `<LineStyle><color>${OPACIDAD_BORDE}${color}</color><width>2</width></LineStyle>`,
    `<PolyStyle><color>${OPACIDAD_RELLENO}${color}</color></PolyStyle>`,
    '</Style>',
  ].join('\n');
}

/** El perímetro: solo el borde (azul #1d4ed8), sin relleno, para que se vean los lotes. */
function estiloLimite(): string {
  return '<Style id="limite"><LineStyle><color>ffd84e1d</color><width>3</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style>';
}

/** Los cinco caracteres especiales de XML. */
function escapar(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
