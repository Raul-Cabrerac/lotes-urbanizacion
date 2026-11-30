import { useState } from 'react';
import { api } from '../api/api';
import type { Cliente } from '../api/tipos';
import { useDatos } from '../utilidades/useDatos';
import { useValorDiferido } from '../utilidades/useValorDiferido';
import { CampoBusqueda } from './Basicos';
import { Icono } from './Icono';
import { ModalCliente } from './ModalCliente';

/** Lista desplegable de clientes, cada uno como "nombre (documento)". */
export function SelectCliente({
  clientes,
  valor,
  onCambiar,
  opcionVacia,
  required,
  testid,
}: {
  clientes: Cliente[];
  valor: number | null;
  onCambiar: (clienteId: number | null) => void;
  /** Texto de la opción sin cliente. */
  opcionVacia: string;
  required?: boolean;
  testid: string;
}) {
  return (
    <select
      value={valor ?? ''}
      onChange={(e) => onCambiar(e.target.value ? Number(e.target.value) : null)}
      required={required}
      data-testid={testid}
    >
      <option value="">{opcionVacia}</option>
      {clientes.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nombreCompleto} ({c.documento})
        </option>
      ))}
    </select>
  );
}

/**
 * Clientes que se ofrecen a la vez en la lista. Con más clientes registrados hay que buscar: la
 * búsqueda la hace la API (`GET /clientes?q=`), no el navegador (docs/DECISIONES.md §21).
 */
const CLIENTES_POR_BUSQUEDA = 20;

/** Selección de cliente con búsqueda y opción de registrar uno nuevo sin salir del formulario. */
export function SelectorCliente({
  valor,
  onCambiar,
  testid,
}: {
  valor: number | null;
  onCambiar: (clienteId: number | null) => void;
  testid: string;
}) {
  const [busqueda, setBusqueda] = useState('');
  const q = useValorDiferido(busqueda.trim());
  const { datos: encontrados } = useDatos(
    () => api.clientes.listarPagina(q, { pagina: 1, porPagina: CLIENTES_POR_BUSQUEDA }),
    [q],
  );
  // El cliente elegido sigue en la lista aunque una búsqueda posterior no lo traiga.
  const [elegido, setElegido] = useState<Cliente | null>(null);
  const [registrando, setRegistrando] = useState(false);

  const lista = encontrados?.elementos ?? [];
  const visibles =
    elegido && elegido.id === valor && !lista.some((c) => c.id === elegido.id) ? [elegido, ...lista] : lista;

  const elegir = (clienteId: number | null) => {
    setElegido(visibles.find((c) => c.id === clienteId) ?? null);
    onCambiar(clienteId);
  };

  return (
    <div className="selector-cliente">
      <div className="fila-campos">
        <CampoBusqueda
          placeholder="Nombre o documento"
          aria-label="Buscar cliente"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          data-testid={`${testid}-buscar`}
        />
        <button type="button" className="boton" onClick={() => setRegistrando(true)} data-testid={`${testid}-nuevo`}>
          <Icono nombre="mas" />
          Nuevo cliente
        </button>
      </div>
      <SelectCliente
        clientes={visibles}
        valor={valor}
        onCambiar={elegir}
        opcionVacia="— Seleccione un cliente —"
        required
        testid={testid}
      />
      {encontrados && (
        <p className="texto-suave pequeno" data-testid={`${testid}-total`}>
          {textoResultados(encontrados.total, lista.length)}
        </p>
      )}
      {registrando && (
        <ModalCliente
          onCerrar={() => setRegistrando(false)}
          onGuardado={(nuevo) => {
            setRegistrando(false);
            setElegido(nuevo);
            onCambiar(nuevo.id);
          }}
        />
      )}
    </div>
  );
}

/** Cuántos clientes encontró la búsqueda y, si no entran todos en la lista, que hay que afinarla. */
function textoResultados(total: number, mostrados: number): string {
  if (total === 0) return 'Ningún cliente coincide con la búsqueda.';
  if (total > mostrados) return `Se muestran ${mostrados} de ${total}: escriba el nombre o el documento para encontrar a otro.`;
  return total === 1 ? '1 cliente.' : `${total} clientes.`;
}
