import { useState, type FormEvent } from 'react';
import { api } from '../../api/api';
import type { LoteDetalle } from '../../api/tipos';
import {
  LONGITUD_MAXIMA_ENTIDAD,
  MAX_CUOTAS,
  METODO_PAGO_POR_DEFECTO,
  METODOS_PAGO,
  operacionesDelLote,
  type MetodoPago,
  type ModalidadPago,
} from '../../dominio';
import type { Venta } from '../../api/tiposOperaciones';
import { Campo, MensajeError } from '../../componentes/Basicos';
import { Modal } from '../../componentes/Modal';
import { SelectorCliente } from '../../componentes/SelectorCliente';
import { numeroOIndefinido } from '../../utilidades/entradas';
import { ETIQUETA_MODALIDAD } from '../../utilidades/estados';
import { bs } from '../../utilidades/formato';
import { useDatos } from '../../utilidades/useDatos';
import { useEnvio } from '../../utilidades/useEnvio';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import { VistaPlanVenta } from './VistaPlanVenta';

/**
 * Condiciones que propone el formulario de venta. Son sugerencias, no reglas: el backend acepta
 * cualquier cuota inicial y número de cuotas válidos (docs/DECISIONES.md §15).
 */
const MODALIDAD_SUGERIDA: ModalidadPago = 'FINANCIADO';
const PORCENTAJE_CUOTA_INICIAL_SUGERIDA = 0.2;
const CUOTAS_SUGERIDAS = 12;

/**
 * Registrar la venta de un lote al contado, en cuotas con la empresa o con un crédito financiado por
 * una entidad (consigna, secciones 8 y 9; docs/DECISIONES.md §24), con la vista previa de su plan de pagos.
 */
export function ModalVenta({
  lote,
  onCerrar,
  onVendido,
  onConflicto,
}: {
  lote: LoteDetalle;
  onCerrar: () => void;
  onVendido: (venta: Venta) => void;
  onConflicto: () => void;
}) {
  const reserva = lote.reservaActiva;
  // Si el lote está reservado, el comprador es quien tiene la reserva (también si la reserva
  // apareció al refrescar tras un 409).
  const [clienteElegido, setClienteElegido] = useState<number | null>(reserva?.cliente.id ?? null);
  const clienteId = reserva ? reserva.cliente.id : clienteElegido;
  const [precio, setPrecio] = useState(String(lote.precio));
  const [modalidad, setModalidad] = useState<ModalidadPago>(MODALIDAD_SUGERIDA);
  const [cuotaInicial, setCuotaInicial] = useState(String(Math.round(lote.precio * PORCENTAJE_CUOTA_INICIAL_SUGERIDA)));
  const [numeroCuotas, setNumeroCuotas] = useState(String(CUOTAS_SUGERIDAS));
  const [fechaPrimeraCuota, setFechaPrimeraCuota] = useState('');
  const [entidad, setEntidad] = useState('');
  const [metodo, setMetodo] = useState<MetodoPago>(METODO_PAGO_POR_DEFECTO);
  const { enviar, enviando, error, setError } = useEnvio({ alConflicto: onConflicto });
  // El máximo de cuotas lo fija el administrador (docs/DECISIONES.md §20); la vista previa del
  // backend ya lo aplica, el campo solo lo anticipa.
  const configuracion = useDatos(() => api.configuracion.obtener(), []);
  const maximoCuotas = configuracion.datos?.maximoCuotas ?? MAX_CUOTAS;

  const condiciones = {
    modalidad,
    precioPactado: numeroOIndefinido(precio) as number,
    ...(modalidad === 'FINANCIADO'
      ? {
          cuotaInicial: numeroOIndefinido(cuotaInicial) ?? 0,
          numeroCuotas: numeroOIndefinido(numeroCuotas),
          fechaPrimeraCuota: fechaPrimeraCuota || undefined,
        }
      : {}),
    // Crédito financiado: cuota inicial del cliente y un único desembolso de la entidad.
    ...(modalidad === 'CREDITO_BANCARIO'
      ? { cuotaInicial: numeroOIndefinido(cuotaInicial) ?? 0, fechaPrimeraCuota: fechaPrimeraCuota || undefined }
      : {}),
  };
  const credito = modalidad === 'CREDITO_BANCARIO';

  // Vista previa del cronograma (la calcula el backend con las mismas reglas que al vender), cuando
  // el usuario deja de escribir. Solo se muestra si corresponde a las condiciones actuales.
  const clavePlan = JSON.stringify(condiciones);
  const claveSimulada = useValorDiferido(clavePlan);
  // Cada cronograma lleva la clave con la que se pidió: así nunca se muestra el de otras condiciones,
  // ni siquiera en el instante entre que cambian y se pide el nuevo.
  const simulacion = useDatos(
    async () => ({ clave: claveSimulada, cuotas: await api.ventas.simularPlan(JSON.parse(claveSimulada) as typeof condiciones) }),
    [claveSimulada],
  );
  const alDia = simulacion.datos?.clave === clavePlan && !simulacion.cargando && !simulacion.error;
  const plan = alDia ? simulacion.datos?.cuotas : null;

  const vender = (e: FormEvent) => {
    e.preventDefault();
    if (!clienteId) return setError('Seleccione un cliente.');
    void enviar(async () =>
      onVendido(
        await api.ventas.registrar({
          loteId: lote.id,
          clienteId,
          metodoPago: metodo,
          ...condiciones,
          ...(credito ? { entidadFinanciera: entidad } : {}),
        }),
      ),
    );
  };


  return (
    <Modal titulo={`Vender lote ${lote.codigo}`} onCerrar={onCerrar} ancho testid="modal-venta">
      <form onSubmit={vender} className="formulario">
        <div className="columnas-venta">
          <div className="formulario">
            <Campo etiqueta="Cliente comprador *">
              {reserva ? (
                <div className="caja caja-ambar" data-testid="venta-cliente-reserva">
                  {reserva.cliente.nombreCompleto} ({reserva.cliente.documento}) — tiene la reserva del lote
                  {reserva.anticipo > 0 && (
                    <div className="pequeno" data-testid="venta-anticipo">
                      Anticipo ya cobrado: {bs(reserva.anticipo)}. Se descuenta de lo que se cobra al firmar.
                    </div>
                  )}
                </div>
              ) : (
                <SelectorCliente valor={clienteId} onCambiar={setClienteElegido} testid="venta-cliente" />
              )}
            </Campo>
            <Campo etiqueta="Precio pactado (Bs) *" ayuda={`Precio de lista: ${bs(lote.precio)}. Queda guardado en la venta aunque luego cambie el precio del lote.`}>
              <input type="number" min="0" step="0.01" value={precio} onChange={(e) => setPrecio(e.target.value)} required data-testid="venta-precio" />
            </Campo>
            <Campo etiqueta="Modalidad de pago">
              <div className="opciones">
                <label>
                  <input type="radio" checked={modalidad === 'CONTADO'} onChange={() => setModalidad('CONTADO')} data-testid="venta-contado" /> {ETIQUETA_MODALIDAD.CONTADO}
                </label>
                <label>
                  <input type="radio" checked={modalidad === 'FINANCIADO'} onChange={() => setModalidad('FINANCIADO')} data-testid="venta-financiado" /> {ETIQUETA_MODALIDAD.FINANCIADO}
                </label>
                <label>
                  <input type="radio" checked={credito} onChange={() => setModalidad('CREDITO_BANCARIO')} data-testid="venta-credito" /> {ETIQUETA_MODALIDAD.CREDITO_BANCARIO}
                </label>
              </div>
            </Campo>
            {credito && (
              <>
                <Campo etiqueta="Entidad financiera *" ayuda="Banco, cooperativa o mutual que presta el saldo y lo paga en un desembolso.">
                  <input value={entidad} onChange={(e) => setEntidad(e.target.value)} maxLength={LONGITUD_MAXIMA_ENTIDAD} required data-testid="venta-entidad-financiera" />
                </Campo>
                <div className="fila-campos">
                  <Campo etiqueta="Cuota inicial del cliente (Bs)">
                    <input type="number" min="0" step="0.01" value={cuotaInicial} onChange={(e) => setCuotaInicial(e.target.value)} data-testid="venta-cuota-inicial" />
                  </Campo>
                  <Campo etiqueta="Fecha esperada del desembolso" ayuda="Si se deja vacía: un mes después de hoy.">
                    <input type="date" value={fechaPrimeraCuota} onChange={(e) => setFechaPrimeraCuota(e.target.value)} data-testid="venta-fecha-desembolso" />
                  </Campo>
                </div>
              </>
            )}
            {modalidad === 'FINANCIADO' && (
              <>
                <div className="fila-campos">
                  <Campo etiqueta="Cuota inicial (Bs)">
                    <input type="number" min="0" step="0.01" value={cuotaInicial} onChange={(e) => setCuotaInicial(e.target.value)} data-testid="venta-cuota-inicial" />
                  </Campo>
                  <Campo etiqueta="Número de cuotas *" ayuda={`Hasta ${maximoCuotas}.`}>
                    <input type="number" min="1" max={maximoCuotas} step="1" value={numeroCuotas} onChange={(e) => setNumeroCuotas(e.target.value)} required data-testid="venta-numero-cuotas" />
                  </Campo>
                </div>
                <Campo etiqueta="Vencimiento de la primera cuota" ayuda="Si se deja vacío: un mes después de hoy.">
                  <input type="date" value={fechaPrimeraCuota} onChange={(e) => setFechaPrimeraCuota(e.target.value)} data-testid="venta-primera-cuota" />
                </Campo>
              </>
            )}
            <Campo etiqueta={modalidad === 'CONTADO' ? 'Método del pago al contado' : 'Método de pago de la cuota inicial'}>
              <select value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)} data-testid="venta-metodo">
                {METODOS_PAGO.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Campo>
          </div>

          <VistaPlanVenta plan={plan} error={simulacion.error} entidad={credito ? entidad : null} />
        </div>

        <MensajeError mensaje={error} testid="venta-error" />
        <div className="modal-pie">
          <button type="button" className="boton" onClick={onCerrar} data-testid="venta-cancelar">
            Cancelar
          </button>
          <button
            type="submit"
            className="boton boton-primario"
            disabled={enviando || !plan || !operacionesDelLote(lote, lote.proyecto.estado).vender}
            data-testid="venta-confirmar"
          >
            {enviando ? 'Registrando…' : 'Confirmar venta'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
