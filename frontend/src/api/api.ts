/** Funciones para cada endpoint de la API REST. */
import { consulta, descargar, pedir } from './http';
import type {
  CondicionComision,
  Configuracion,
  EstadoLote,
  EstadoReserva,
  EstadoVenta,
  MetodoPago,
  ModalidadPago,
  Pagina,
  Paginacion,
  ResumenComisiones,
  Rol,
} from '../dominio';
import type { Cliente, Lote, LoteDetalle, Poligono, Proyecto, ProyectoDetalle, ProyectoListado, Usuario } from './tipos';
import type {
  ClienteDetalle,
  Comision,
  CuotaSimulada,
  PortalCliente,
  Reporte,
  Reserva,
  ResultadoImportacion,
  UsuarioListado,
  Venta,
} from './tiposOperaciones';

interface DatosProyecto {
  nombre: string;
  descripcion: string;
  ubicacion: string;
}

interface DatosLote {
  codigo: string;
  manzano: string;
  etapa: string;
  precio: number;
  superficieM2?: number | null;
  dimensiones?: string;
  geometria?: Poligono;
}

export interface FiltrosLotes {
  estado?: EstadoLote | '';
  manzano?: string;
  etapa?: string;
  q?: string;
  precioMin?: number | '';
  precioMax?: number | '';
}

interface DatosCliente {
  nombreCompleto: string;
  documento: string;
  telefono: string;
  email: string;
  direccion: string;
}

interface DatosVenta {
  loteId: number;
  clienteId: number;
  modalidad: ModalidadPago;
  precioPactado?: number;
  cuotaInicial?: number;
  numeroCuotas?: number;
  fechaPrimeraCuota?: string;
  metodoPago?: MetodoPago;
  entidadFinanciera?: string;
}

interface FiltrosComisiones {
  asesorId?: number | '';
  condicion?: CondicionComision | '';
}

interface FiltrosReservas {
  estado: EstadoReserva | '';
}

interface FiltrosVentas {
  estado?: EstadoVenta | '';
  proyectoId?: number | '';
  clienteId?: number | '';
}

export const api = {
  auth: {
    login: (email: string, password: string) =>
      pedir<{ token: string; usuario: Usuario }>('POST', '/auth/login', { email, password }),
    yo: () => pedir<Usuario>('GET', '/auth/yo'),
  },

  proyectos: {
    listar: () => pedir<ProyectoListado[]>('GET', '/proyectos'),
    listarPagina: (paginacion: Paginacion) => pedir<Pagina<ProyectoListado>>('GET', `/proyectos${consulta({ ...paginacion })}`),
    obtener: (id: number) => pedir<ProyectoDetalle>('GET', `/proyectos/${id}`),
    crear: (datos: DatosProyecto) => pedir<Proyecto>('POST', '/proyectos', datos),
    actualizar: (id: number, datos: DatosProyecto) => pedir<Proyecto>('PUT', `/proyectos/${id}`, datos),
    publicar: (id: number) => pedir<Proyecto>('POST', `/proyectos/${id}/publicar`),
    definirLimite: (id: number, geometria: Poligono) => pedir<Proyecto>('PUT', `/proyectos/${id}/limite`, { geometria }),
    lotes: (id: number, filtros: FiltrosLotes = {}) =>
      pedir<Lote[]>('GET', `/proyectos/${id}/lotes${consulta({ ...filtros })}`),
    crearLote: (id: number, datos: DatosLote) => pedir<Lote>('POST', `/proyectos/${id}/lotes`, datos),
    importarKml: (id: number, datos: { kml: string; precioPorDefecto?: number; manzanoPorDefecto?: string; etapaPorDefecto?: string }) =>
      pedir<ResultadoImportacion>('POST', `/proyectos/${id}/lotes/importar-kml`, datos),
    exportarKml: (id: number) => descargar(`/proyectos/${id}/lotes/exportar-kml`),
  },

  lotes: {
    obtener: (id: number) => pedir<LoteDetalle>('GET', `/lotes/${id}`),
    actualizar: (id: number, datos: Partial<DatosLote>) => pedir<Lote>('PUT', `/lotes/${id}`, datos),
    cambiarEstado: (id: number, estado: EstadoLote) => pedir<Lote>('PATCH', `/lotes/${id}/estado`, { estado }),
    eliminar: (id: number) => pedir<void>('DELETE', `/lotes/${id}`),
    analizarGeometria: (geometria: Poligono) =>
      pedir<{ superficieM2: number; dimensiones: string }>('POST', '/lotes/analizar-geometria', { geometria }),
  },

  clientes: {
    listar: (q?: string) => pedir<Cliente[]>('GET', `/clientes${consulta({ q })}`),
    listarPagina: (q: string, paginacion: Paginacion) =>
      pedir<Pagina<Cliente>>('GET', `/clientes${consulta({ q, ...paginacion })}`),
    obtener: (id: number) => pedir<ClienteDetalle>('GET', `/clientes/${id}`),
    crear: (datos: DatosCliente) => pedir<Cliente>('POST', '/clientes', datos),
    actualizar: (id: number, datos: DatosCliente) => pedir<Cliente>('PUT', `/clientes/${id}`, datos),
  },

  reservas: {
    listar: (filtros: FiltrosReservas) => pedir<Reserva[]>('GET', `/reservas${consulta({ ...filtros })}`),
    listarPagina: (filtros: FiltrosReservas, paginacion: Paginacion) =>
      pedir<Pagina<Reserva>>('GET', `/reservas${consulta({ ...filtros, ...paginacion })}`),
    crear: (datos: {
      loteId: number;
      clienteId: number;
      fechaVencimiento?: string | null;
      observacion?: string;
      anticipo: number;
      metodoAnticipo?: MetodoPago;
    }) => pedir<Reserva>('POST', '/reservas', datos),
    cancelar: (id: number, motivo: string) => pedir<Reserva>('POST', `/reservas/${id}/cancelar`, { motivo }),
  },

  ventas: {
    listar: (filtros: FiltrosVentas = {}) => pedir<Venta[]>('GET', `/ventas${consulta({ ...filtros })}`),
    listarPagina: (filtros: FiltrosVentas, paginacion: Paginacion) =>
      pedir<Pagina<Venta>>('GET', `/ventas${consulta({ ...filtros, ...paginacion })}`),
    obtener: (id: number) => pedir<Venta>('GET', `/ventas/${id}`),
    simularPlan: (datos: Omit<DatosVenta, 'loteId' | 'clienteId' | 'metodoPago'> & { precioPactado: number }) =>
      pedir<CuotaSimulada[]>('POST', '/ventas/simular-plan', datos),
    registrar: (datos: DatosVenta) => pedir<Venta>('POST', '/ventas', datos),
    anular: (id: number, motivo: string) => pedir<Venta>('POST', `/ventas/${id}/anular`, { motivo }),
    registrarPago: (id: number, datos: { cuotaId: number; monto: number; metodo: MetodoPago; referencia: string }) =>
      pedir<Venta>('POST', `/ventas/${id}/pagos`, datos),
  },

  pagos: {
    anular: (id: number, motivo: string) => pedir<Venta>('POST', `/pagos/${id}/anular`, { motivo }),
  },

  usuarios: {
    listar: () => pedir<UsuarioListado[]>('GET', '/usuarios'),
    listarPagina: (paginacion: Paginacion) => pedir<Pagina<UsuarioListado>>('GET', `/usuarios${consulta({ ...paginacion })}`),
    crear: (datos: { nombre: string; email: string; password: string; rol: Rol; clienteId?: number | null }) =>
      pedir<UsuarioListado>('POST', '/usuarios', datos),
    cambiarActivo: (id: number, activo: boolean) => pedir<UsuarioListado>('PATCH', `/usuarios/${id}`, { activo }),
  },

  portal: {
    misOperaciones: () => pedir<PortalCliente>('GET', '/portal/mis-operaciones'),
  },

  reportes: {
    resumen: () => pedir<Reporte>('GET', '/reportes/resumen'),
  },

  comisiones: {
    listarPagina: (filtros: FiltrosComisiones, paginacion: Paginacion) =>
      pedir<Pagina<Comision> & { resumen: ResumenComisiones }>('GET', `/comisiones${consulta({ ...filtros, ...paginacion })}`),
  },

  configuracion: {
    obtener: () => pedir<Configuracion>('GET', '/configuracion'),
    actualizar: (cambios: Partial<Configuracion>) => pedir<Configuracion>('PUT', '/configuracion', cambios),
  },
};
