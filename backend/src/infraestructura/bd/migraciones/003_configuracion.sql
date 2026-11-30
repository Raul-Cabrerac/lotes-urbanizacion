-- Valores clave del negocio que el administrador cambia desde la pantalla «Configuración»
-- (docs/DECISIONES.md §20). Una fila por valor que se cambió alguna vez; una clave sin fila usa su
-- valor por defecto (backend/src/dominio/configuracion.ts). Por eso, al vaciar la base o al
-- reiniciar los datos demo, la configuración vuelve sola a los valores por defecto.
CREATE TABLE configuracion (
  clave              TEXT PRIMARY KEY,
  valor              NUMERIC(12, 2) NOT NULL,
  actualizado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por_id INTEGER REFERENCES usuarios (id)
);
