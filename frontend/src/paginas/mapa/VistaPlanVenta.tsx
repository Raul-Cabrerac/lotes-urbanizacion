import type { CuotaSimulada } from '../../api/tiposOperaciones';
import { MensajeError } from '../../componentes/Basicos';
import { NUMERO_CUOTA_AL_FIRMAR, sumar } from '../../dominio';
import { bs, fecha } from '../../utilidades/formato';

/**
 * Vista previa del plan de pagos del formulario de venta, calculada por el backend con las mismas
 * reglas que al vender. Con `entidad` (crédito financiado) muestra el desembolso de la entidad en
 * vez de la tabla de cuotas mensuales.
 */
export function VistaPlanVenta({
  plan,
  error,
  entidad,
}: {
  plan: CuotaSimulada[] | null | undefined;
  error: string | null;
  /** El nombre que se está escribiendo en un crédito financiado; null en las demás modalidades. */
  entidad: string | null;
}) {
  const cuotaACobrar = plan?.find((c) => c.numero === NUMERO_CUOTA_AL_FIRMAR);
  const siguientes = plan?.filter((c) => c.numero !== NUMERO_CUOTA_AL_FIRMAR) ?? [];
  const mensuales = entidad === null ? siguientes : [];
  const filasVisibles = mensuales.length > 8 ? [...mensuales.slice(0, 5), null, ...mensuales.slice(-2)] : mensuales;

  return (
    <div className="vista-plan" data-testid="venta-vista-plan">
      <h3>Plan de pagos</h3>
      <MensajeError mensaje={error} testid="venta-error-plan" />
      {plan && (
        <>
          {cuotaACobrar && (
            <div className="caja caja-verde">
              {cuotaACobrar.concepto}: <strong>{bs(cuotaACobrar.monto)}</strong> — se registra como pagada al confirmar la venta.
            </div>
          )}
          {entidad !== null &&
            siguientes.map((c) => (
              <div key={c.numero} className="caja caja-ambar" data-testid="venta-desembolso">
                {c.concepto} de {entidad.trim() || 'la entidad financiera'}: <strong>{bs(c.monto)}</strong> — vence el{' '}
                {fecha(c.fechaVencimiento)}. Se registra como pagado cuando la entidad deposita.
              </div>
            ))}
          {mensuales.length > 0 && (
            <table className="tabla tabla-compacta">
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Vence</th>
                  <th className="numero">Monto</th>
                </tr>
              </thead>
              <tbody>
                {filasVisibles.map((c, i) =>
                  c ? (
                    <tr key={c.numero}>
                      <td>{c.numero}</td>
                      <td>{fecha(c.fechaVencimiento)}</td>
                      <td className="numero">{bs(c.monto)}</td>
                    </tr>
                  ) : (
                    <tr key={`puntos-${i}`}>
                      <td colSpan={3} className="texto-suave">
                        …
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          )}
          {mensuales.length > 0 && (
            <p className="texto-suave pequeno">
              {mensuales.length} cuotas mensuales · saldo a financiar {bs(sumar(...mensuales.map((c) => c.monto)))}
            </p>
          )}
        </>
      )}
    </div>
  );
}
