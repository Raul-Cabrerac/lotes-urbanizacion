import {
  calcularComisionReserva,
  calcularComisionVenta,
  resumirComisiones,
  type Comision,
  type CondicionComision,
  type ResumenComisiones,
} from '../../dominio/comision';
import { comparar } from '../../dominio/dinero';
import { paginarEnMemoria, type Pagina, type Paginacion } from '../../dominio/paginacion';
import { asesorDelAlcance } from '../../dominio/permisos';
import { resumirPlan } from '../../dominio/planPagos';
import type {
  ClienteResumen,
  LoteResumen,
  Referencia,
  Reloj,
  ReservaVista,
  UnidadDeTrabajo,
  UsuarioActual,
  VentaVista,
} from '../puertos';

export interface FiltrosComisiones {
  /** Solo lo usa el administrador; un asesor siempre ve las suyas. */
  asesorId?: number;
  condicion?: CondicionComision;
  proyectoId?: number;
}

/** Una comisión con la operación que la origina. */
export interface ComisionVista extends Comision {
  /** 'venta-12' o 'reserva-5': único entre las dos listas. */
  id: string;
  origen: 'VENTA' | 'RESERVA';
  operacionId: number;
  condicion: CondicionComision;
  fecha: Date;
  asesor: Referencia;
  lote: LoteResumen;
  cliente: ClienteResumen;
  /** El banco del crédito financiado; vacío en lo demás. */
  entidadFinanciera: string;
}

export type PaginaComisiones = Pagina<ComisionVista> & { resumen: ResumenComisiones };

/**
 * Comisiones de los asesores (docs/DECISIONES.md §24): una por venta y una por reserva que tengan
 * porcentaje de comisión. Lo ganado se calcula con lo cobrado hasta hoy, así que no se guarda nada.
 * El administrador ve las de todos; el asesor, solo las suyas.
 */
export class ComisionServicio {
  constructor(
    private readonly uow: UnidadDeTrabajo,
    private readonly reloj: Reloj,
  ) {}

  /** Una página, de la más nueva a la más vieja, con los totales de todas las que cumplen los filtros. */
  async listarPagina(filtros: FiltrosComisiones, paginacion: Paginacion, usuario: UsuarioActual): Promise<PaginaComisiones> {
    const comisiones = await this.listar(filtros, usuario);
    return { ...paginarEnMemoria(comisiones, paginacion), resumen: resumirComisiones(comisiones) };
  }

  /** Las operaciones sin comisión (0 %) no aparecen. */
  async listar(filtros: FiltrosComisiones, usuario: UsuarioActual): Promise<ComisionVista[]> {
    const alcance = { asesorId: asesorDelAlcance(usuario, filtros.asesorId), proyectoId: filtros.proyectoId };
    const { condicion } = filtros;
    const ventas = condicion === 'RESERVA' ? [] : await this.uow.repos.ventas.listar(alcance);
    const reservas = condicion === undefined || condicion === 'RESERVA' ? await this.uow.repos.reservas.listar(alcance) : [];
    const hoy = this.reloj.hoy();
    return [
      ...ventas.map((venta) => comisionDeVenta(venta, resumirPlan(venta.precioPactado, venta.cuotas, venta.pagos, hoy).totalPagado)),
      ...reservas.map(comisionDeReserva),
    ]
      .filter((comision) => condicion === undefined || comision.condicion === condicion)
      .filter((comision) => comparar(comision.total, 0) > 0)
      .sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
  }
}

export function comisionDeVenta(venta: VentaVista, totalPagado: number): ComisionVista {
  return {
    ...calcularComisionVenta(venta, totalPagado),
    id: `venta-${venta.id}`,
    origen: 'VENTA',
    operacionId: venta.id,
    condicion: venta.modalidad,
    fecha: venta.fecha,
    asesor: venta.asesor,
    lote: venta.lote,
    cliente: venta.cliente,
    entidadFinanciera: venta.entidadFinanciera,
  };
}

export function comisionDeReserva(reserva: ReservaVista): ComisionVista {
  return {
    ...calcularComisionReserva(reserva),
    id: `reserva-${reserva.id}`,
    origen: 'RESERVA',
    operacionId: reserva.id,
    condicion: 'RESERVA',
    fecha: reserva.fecha,
    asesor: reserva.asesor,
    lote: reserva.lote,
    cliente: reserva.cliente,
    entidadFinanciera: '',
  };
}
