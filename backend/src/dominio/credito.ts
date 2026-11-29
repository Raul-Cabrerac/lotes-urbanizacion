/**
 * Crédito financiado por una entidad financiera (docs/DECISIONES.md §24): un banco, una cooperativa
 * o una mutual le presta al cliente lo que falta y le paga el lote a la empresa en un solo
 * desembolso. El plan de pagos tiene la cuota inicial del cliente (número 0, se cobra al firmar) y
 * la cuota «Desembolso del crédito» (número 1): se registra como pagada cuando la entidad deposita,
 * y recién entonces el saldo llega a 0.
 */
import { ErrorReglaNegocio } from './errores';
import type { ModalidadPago } from './tipos';

/** Concepto de la única cuota después de la inicial: la paga la entidad, no el cliente. */
export const CONCEPTO_DESEMBOLSO = 'Desembolso del crédito';

/** El crédito tiene una sola cuota después de la inicial: el desembolso. */
export const CUOTAS_CREDITO_BANCARIO = 1;

/** Largo máximo del nombre de la entidad (lo valida zod; aquí, para el formulario). */
export const LONGITUD_MAXIMA_ENTIDAD = 120;

/**
 * La entidad que se guarda en la venta. En un crédito financiado es obligatoria, porque es quien
 * paga el desembolso; en las demás modalidades queda vacía aunque se haya enviado.
 */
export function entidadFinancieraDeLaVenta(modalidad: ModalidadPago, entidad: string | undefined): string {
  if (modalidad !== 'CREDITO_BANCARIO') return '';
  const nombre = (entidad ?? '').trim();
  if (nombre === '') {
    throw new ErrorReglaNegocio(
      'ENTIDAD_FINANCIERA_REQUERIDA',
      'Indique la entidad financiera (banco, cooperativa o mutual) que otorga el crédito.',
    );
  }
  return nombre;
}
