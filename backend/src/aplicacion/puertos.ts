/**
 * Puertos (interfaces) que necesita la capa de aplicación.
 *
 * Los servicios dependen de estas interfaces y no de PostgreSQL, Express o bcrypt
 * (principio de inversión de dependencias). Gracias a eso, en los tests se
 * pueden reemplazar por dobles de prueba (mocks/stubs/fakes): por ejemplo, un
 * Reloj fijo para probar vencimientos o un repositorio en memoria.
 *
 * Los repositorios están en repositorios.ts y se reexportan aquí: todo se importa desde puertos.
 */
import type { Configuracion } from '../dominio/configuracion';
import type { FechaISO } from '../dominio/fechas';
import type { PoligonoGeoJSON } from '../dominio/geometria';
import type { Permiso } from '../dominio/permisos';
import type { EstadoLote, Rol } from '../dominio/tipos';
import type { Repositorios } from './repositorios';

export type * from './repositorios';

// ----------------------------------------------------------------------------
// Servicios técnicos
// ----------------------------------------------------------------------------

/** Fuente de la fecha y hora actual (en los tests se reemplaza por una fecha fija). */
export interface Reloj {
  ahora(): Date;
  hoy(): FechaISO;
}

export interface Hasher {
  hashear(texto: string): Promise<string>;
  comparar(texto: string, hash: string): Promise<boolean>;
}

export interface DatosToken {
  usuarioId: number;
}

export interface ServicioTokens {
  generar(datos: DatosToken): string;
  /** Lanza ErrorNoAutenticado si el token es inválido o expiró. */
  verificar(token: string): DatosToken;
}

/** Elemento (Placemark) leído de un archivo KML. */
export interface PlacemarkKml {
  nombre: string;
  propiedades: Record<string, string>; // ExtendedData, con claves en minúsculas
  geometria: unknown; // Polygon GeoJSON sin validar, o null si el elemento no es un polígono
}

export interface LectorKml {
  /** Lanza KML_INVALIDO si el contenido no es un KML legible. */
  leer(contenido: string): PlacemarkKml[];
}

/** Un lote tal como se escribe en el KML exportado (docs/DECISIONES.md §23). */
export interface LoteKml {
  codigo: string;
  estado: EstadoLote;
  /** ExtendedData: las mismas claves que lee la importación (codigo, manzano, precio...). */
  propiedades: Record<string, string>;
  geometria: PoligonoGeoJSON;
}

/** El proyecto completo que se exporta a KML: perímetro y lotes. */
export interface DocumentoKml {
  nombre: string;
  descripcion: string;
  limite: PoligonoGeoJSON | null;
  lotes: LoteKml[];
}

export interface EscritorKml {
  /** Devuelve el texto del archivo KML, listo para abrir en Google Earth o volver a importar. */
  escribir(documento: DocumentoKml): string;
}

/** De dónde leen los servicios los valores clave del negocio que fija el administrador. */
export interface FuenteConfiguracion {
  obtener(): Promise<Configuracion>;
}

/** Un navegador conectado por WebSocket para recibir los cambios en vivo (docs/DECISIONES.md §22). */
export interface ConexionEnVivo {
  enviar(texto: string): void;
  cerrar(codigo: number, motivo: string): void;
}

/** Usuario autenticado que realiza la operación. */
export interface UsuarioActual {
  id: number;
  nombre: string;
  email: string;
  rol: Rol;
  clienteId: number | null;
  permisos: Permiso[];
}

/**
 * Unidad de trabajo: agrupa varias escrituras en UNA transacción.
 * Si algo falla dentro de `transaccion`, no se guarda nada (atomicidad):
 * por ejemplo, registrar una venta y marcar el lote como VENDIDO.
 *
 * Orden de bloqueo, el mismo en todas las operaciones para que dos transacciones simultáneas no se
 * esperen mutuamente (deadlock): proyecto -> lote (publicar, eliminar lote), reserva -> lote
 * (cancelar, vencer, vender) y venta -> pago (registrar y anular pagos).
 */
export interface UnidadDeTrabajo {
  readonly repos: Repositorios;
  transaccion<T>(trabajo: (repos: Repositorios) => Promise<T>): Promise<T>;
}
