-- Crédito financiado por una entidad financiera y comisiones del asesor (docs/DECISIONES.md §24).
--
-- 1. Tercera modalidad de venta: CREDITO_BANCARIO. El banco, la cooperativa o la mutual paga el
--    saldo en un desembolso; la venta guarda su nombre (vacío en las demás modalidades).
-- 2. El porcentaje de comisión se congela en la venta y en la reserva al registrarlas, como el
--    precio pactado: si el administrador lo cambia después, las operaciones hechas no cambian.
--    Lo ganado no se guarda: se calcula con lo cobrado (backend/src/dominio/comision.ts).
-- Las ventas y reservas anteriores a esta migración quedan con 0 % (no pagaban comisión).
ALTER TABLE ventas DROP CONSTRAINT ventas_modalidad_check;
ALTER TABLE ventas
  ADD CONSTRAINT ventas_modalidad_check CHECK (modalidad IN ('CONTADO', 'FINANCIADO', 'CREDITO_BANCARIO')),
  ADD COLUMN entidad_financiera TEXT NOT NULL DEFAULT '',
  ADD COLUMN porcentaje_comision NUMERIC(5, 2) NOT NULL DEFAULT 0
    CHECK (porcentaje_comision BETWEEN 0 AND 100);

ALTER TABLE reservas
  ADD COLUMN porcentaje_comision NUMERIC(5, 2) NOT NULL DEFAULT 0
    CHECK (porcentaje_comision BETWEEN 0 AND 100);
