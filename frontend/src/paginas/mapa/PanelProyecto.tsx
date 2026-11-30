import { Link } from 'react-router';
import type { FiltrosLotes } from '../../api/api';
import type { Lote, ProyectoDetalle } from '../../api/tipos';
import { admite, ESTADOS_LOTE, OPERACIONES_PROYECTO, tienePrecio, type EstadoLote } from '../../dominio';
import { useSesion } from '../../auth/Sesion';
import { CampoBusqueda, Cargando, Insignia } from '../../componentes/Basicos';
import { Icono } from '../../componentes/Icono';
import { Paginacion } from '../../componentes/Paginacion';
import { ASPECTO_ESTADO, estiloEstado } from '../../utilidades/estados';
import { bs, m2 } from '../../utilidades/formato';
import { usePaginaEnMemoria } from '../../utilidades/usePaginaEnMemoria';

/** Lotes por página en la lista lateral (docs/DECISIONES.md §21). */
const LOTES_POR_PAGINA = 50;

interface Props {
  proyecto: ProyectoDetalle;
  lotes: Lote[] | null;
  filtros: FiltrosLotes;
  onFiltros: (cambiar: (filtros: FiltrosLotes) => FiltrosLotes) => void;
  busqueda: string;
  onBusqueda: (texto: string) => void;
  seleccionadoId: number | null;
  onSeleccionar: (id: number) => void;
  onEditarProyecto: () => void;
  onPublicar: () => void;
}

/** Columna izquierda del mapa: datos del proyecto, contadores por estado, filtros y lista de lotes. */
export function PanelProyecto(props: Props) {
  const { proyecto, lotes, filtros, onFiltros, seleccionadoId } = props;
  const { puede } = useSesion();
  const { resumen } = proyecto;
  const { pagina, cambiarPagina } = usePaginaEnMemoria(lotes, {
    porPagina: LOTES_POR_PAGINA,
    filtros: [filtros, props.busqueda],
    seleccionadoId,
  });

  return (
    <aside className="panel-lateral">
      <Link to="/proyectos" className="enlace-volver" data-testid="volver-proyectos">
        <Icono nombre="volver" />
        Proyectos
      </Link>
      <div className="fila-espaciada">
        <h1 data-testid="proyecto-titulo">{proyecto.nombre}</h1>
        <Insignia estado={proyecto.estado} testid="proyecto-estado" />
      </div>
      <p className="proyecto-ubicacion">
        <Icono nombre="ubicacion" tamano={14} />
        {proyecto.ubicacion}
      </p>
      {proyecto.descripcion && <p className="descripcion pequeno">{proyecto.descripcion}</p>}

      {puede('proyectos:gestionar') && (
        <div className="acciones-panel">
          <button className="boton boton-chico" onClick={props.onEditarProyecto} data-testid="editar-proyecto">
            Editar proyecto
          </button>
          {admite(OPERACIONES_PROYECTO.publicar, proyecto.estado) && (
            <button
              className="boton boton-chico boton-primario"
              onClick={props.onPublicar}
              data-testid="publicar-proyecto"
            >
              Publicar
            </button>
          )}
        </div>
      )}

      <div className="contadores" role="group" aria-label="Filtrar lotes por estado">
        {ESTADOS_LOTE.map((estado) => (
          <button
            key={estado}
            type="button"
            className="contador"
            style={estiloEstado(estado)}
            aria-pressed={filtros.estado === estado}
            onClick={() => onFiltros((f) => ({ ...f, estado: f.estado === estado ? '' : estado }))}
            data-testid={`contador-${estado}`}
          >
            <span>{ASPECTO_ESTADO[estado].etiqueta}</span>
            <strong>{resumen.porEstado[estado]}</strong>
          </button>
        ))}
      </div>

      <div className="filtros">
        <select
          value={filtros.estado}
          onChange={(e) => onFiltros((f) => ({ ...f, estado: e.target.value as EstadoLote | '' }))}
          aria-label="Estado"
          data-testid="filtro-estado"
        >
          <option value="">Estado: todos</option>
          {ESTADOS_LOTE.map((estado) => (
            <option key={estado} value={estado}>
              {ASPECTO_ESTADO[estado].etiqueta}
            </option>
          ))}
        </select>
        <select
          value={filtros.etapa}
          onChange={(e) => onFiltros((f) => ({ ...f, etapa: e.target.value }))}
          aria-label="Etapa"
          data-testid="filtro-etapa"
        >
          <option value="">Etapa: todas</option>
          {resumen.etapas.map((etapa) => (
            <option key={etapa}>{etapa}</option>
          ))}
        </select>
        <select
          value={filtros.manzano}
          onChange={(e) => onFiltros((f) => ({ ...f, manzano: e.target.value }))}
          aria-label="Manzano"
          data-testid="filtro-manzano"
        >
          <option value="">Manzano: todos</option>
          {resumen.manzanos.map((manzano) => (
            <option key={manzano} value={manzano}>
              Manzano {manzano}
            </option>
          ))}
        </select>
        <CampoBusqueda
          placeholder="Código"
          aria-label="Buscar por código"
          value={props.busqueda}
          onChange={(e) => props.onBusqueda(e.target.value)}
          data-testid="filtro-busqueda"
        />
        <input
          type="number"
          min="0"
          step="1000"
          placeholder="Presupuesto mín"
          aria-label="Presupuesto mínimo"
          value={filtros.precioMin ?? ''}
          onChange={(e) => {
            const numero = e.target.value === '' ? '' : Number(e.target.value);
            const val = numero === '' || Number.isNaN(numero) ? '' : Math.max(0, numero);
            onFiltros((f) => ({ ...f, precioMin: val }));
          }}
          data-testid="filtro-precio-min"
        />
        <input
          type="number"
          min="0"
          step="1000"
          placeholder="Presupuesto máx"
          aria-label="Presupuesto máximo"
          value={filtros.precioMax ?? ''}
          onChange={(e) => {
            const numero = e.target.value === '' ? '' : Number(e.target.value);
            const val = numero === '' || Number.isNaN(numero) ? '' : Math.max(0, numero);
            onFiltros((f) => ({ ...f, precioMax: val }));
          }}
          data-testid="filtro-precio-max"
        />
      </div>
      {filtros.precioMin !== '' &&
        filtros.precioMin !== undefined &&
        filtros.precioMax !== '' &&
        filtros.precioMax !== undefined &&
        filtros.precioMin > filtros.precioMax && (
          <div className="alerta alerta-error pequeno" role="alert" data-testid="filtro-presupuesto-error">
            El presupuesto mínimo no puede ser mayor que el máximo.
          </div>
        )}

      <div className="lista-lotes" data-testid="lista-lotes">
        {!lotes && <Cargando />}
        {lotes?.length === 0 && (
          <div className="vacio pequeno" data-testid="lista-lotes-vacia">
            {(filtros.precioMin !== '' && filtros.precioMin !== undefined) ||
            (filtros.precioMax !== '' && filtros.precioMax !== undefined)
              ? 'Ningún lote disponible coincide con el presupuesto indicado.'
              : 'Ningún lote coincide con los filtros.'}
          </div>
        )}
        {pagina?.elementos.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`item-lote ${l.id === seleccionadoId ? 'seleccionado' : ''}`}
            aria-current={l.id === seleccionadoId ? 'true' : undefined}
            onClick={() => props.onSeleccionar(l.id)}
            data-testid={`item-lote-${l.codigo}`}
            data-estado={l.estado}
          >
            <span className="punto" style={estiloEstado(l.estado)} />
            <span className="item-lote-codigo">{l.codigo}</span>
            <span className="item-lote-info">
              {l.manzano && `Mz ${l.manzano} · `}
              {m2(l.superficieM2)}
            </span>
            <span className="item-lote-precio">{tienePrecio(l.precio) ? bs(l.precio) : 'Sin precio'}</span>
          </button>
        ))}
      </div>
      {pagina && <Paginacion pagina={pagina} onCambiar={cambiarPagina} />}

      <ResumenManzanos resumen={resumen} />
    </aside>
  );
}

/**
 * Tabla plegable con la cantidad de lotes por etapa y manzano (consigna §3 y §10), con una columna
 * por estado (también BLOQUEADO: el administrador puede retirar un lote de la venta): la inicial,
 * con el nombre completo al pasar el puntero.
 */
function ResumenManzanos({ resumen }: { resumen: ProyectoDetalle['resumen'] }) {
  return (
    <details className="resumen-manzanos" data-testid="resumen-manzanos">
      <summary>
        Resumen por etapa y manzano
        <Icono nombre="abajo" />
      </summary>
      <table className="tabla tabla-compacta">
        <thead>
          <tr>
            <th>Etapa</th>
            <th>Mz</th>
            <th className="numero">Total</th>
            {ESTADOS_LOTE.map((estado) => (
              <th key={estado} className="numero" title={ASPECTO_ESTADO[estado].plural}>
                {ASPECTO_ESTADO[estado].etiqueta[0]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resumen.porManzano.map((g) => (
            <tr key={`${g.etapa}-${g.manzano}`}>
              <td>{g.etapa || '—'}</td>
              <td>{g.manzano || '—'}</td>
              <td className="numero">{g.total}</td>
              {ESTADOS_LOTE.map((estado) => (
                <td key={estado} className="numero">
                  {g.porEstado[estado]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="texto-suave pequeno">
        Superficie total {m2(resumen.superficieTotalM2)} · disponible a la venta{' '}
        {bs(resumen.valorDisponible)}
      </p>
    </details>
  );
}
