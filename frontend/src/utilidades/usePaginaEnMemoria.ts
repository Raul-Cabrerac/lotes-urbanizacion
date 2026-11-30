import { useCallback, useState } from 'react';
import { paginaDelIndice, paginarEnMemoria, type Paginacion } from '../dominio';

/**
 * Pagina en el navegador una lista que ya llegó completa: la lista de lotes del mapa
 * (docs/DECISIONES.md §21). La API la manda entera porque el mapa necesita todos los lotes.
 * - Si cambian los filtros, vuelve a la página 1.
 * - Si se selecciona un elemento que está en otra página (por ejemplo, con un clic en el mapa),
 *   salta a su página para que se vea resaltado en la lista.
 */
export function usePaginaEnMemoria<T extends { id: number }>(
  todos: readonly T[] | null,
  { porPagina, filtros, seleccionadoId }: { porPagina: number; filtros: unknown; seleccionadoId: number | null },
) {
  const [paginacion, setPaginacion] = useState<Paginacion>({ pagina: 1, porPagina });

  const claveFiltros = JSON.stringify(filtros);
  const [filtrosAnteriores, setFiltrosAnteriores] = useState(claveFiltros);
  if (claveFiltros !== filtrosAnteriores) {
    setFiltrosAnteriores(claveFiltros);
    setPaginacion((actual) => ({ ...actual, pagina: 1 }));
  }

  // La selección se atiende una vez, cuando ya llegó la lista: después el usuario puede cambiar de
  // página sin que la lista vuelva a saltar al lote seleccionado.
  const [seleccionAtendida, setSeleccionAtendida] = useState<number | null>(null);
  if (todos && seleccionadoId !== seleccionAtendida) {
    setSeleccionAtendida(seleccionadoId);
    const indice = todos.findIndex((elemento) => elemento.id === seleccionadoId);
    if (indice >= 0) {
      setPaginacion((actual) => ({ ...actual, pagina: paginaDelIndice(indice, actual.porPagina) }));
    }
  }

  const cambiarPagina = useCallback((pagina: number, nuevaCantidad: number) => {
    setPaginacion({ pagina, porPagina: nuevaCantidad });
  }, []);

  return { pagina: todos ? paginarEnMemoria(todos, paginacion) : null, cambiarPagina };
}
