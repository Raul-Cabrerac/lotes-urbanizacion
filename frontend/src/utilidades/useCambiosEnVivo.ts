import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { conectarEnVivo, escucharCambios, estadoEnVivo, seguirEstadoEnVivo } from '../api/tiempoReal';
import { seguirSesion, sesionGuardada } from '../auth/sesionGuardada';
import type { RecursoEnVivo } from '../dominio';

/**
 * Vuelve a pedir los datos de la pantalla cuando otro usuario cambia alguno de `recursos`
 * (docs/DECISIONES.md §22).
 *
 * Con `enPausa` (un diálogo abierto, un dibujo a medias) no refresca: el diálogo sigue con lo que
 * el usuario vio y, si otro lo cambió, la API responde 409 como siempre. El cambio queda pendiente
 * y se aplica una sola vez al salir de la pausa.
 */
export function useCambiosEnVivo(recursos: readonly RecursoEnVivo[], alCambiar: () => unknown, enPausa = false) {
  const ultimoAlCambiar = useRef(alCambiar);
  const pausada = useRef(enPausa);
  const [pendiente, setPendiente] = useState(false);
  const clave = recursos.join(',');

  useEffect(() => {
    ultimoAlCambiar.current = alCambiar;
    pausada.current = enPausa;
  });

  useEffect(() => {
    const escuchados = clave.split(',');
    return escucharCambios((cambio) => {
      if (cambio !== 'todo' && !escuchados.includes(cambio)) return;
      if (pausada.current) setPendiente(true);
      else void ultimoAlCambiar.current();
    });
  }, [clave]);

  useEffect(() => {
    if (enPausa || !pendiente) return;
    setPendiente(false);
    void ultimoAlCambiar.current();
  }, [enPausa, pendiente]);
}

/** Estado de la conexión en vivo, para mostrarlo en la barra. */
export function useEstadoEnVivo() {
  return useSyncExternalStore(seguirEstadoEnVivo, estadoEnVivo);
}

/** Mantiene abierta la conexión en vivo mientras hay sesión (se usa una vez, en el Layout). */
export function useConexionEnVivo() {
  const token = useSyncExternalStore(seguirSesion, sesionGuardada)?.token ?? null;
  useEffect(() => (token ? conectarEnVivo(token) : undefined), [token]);
}
