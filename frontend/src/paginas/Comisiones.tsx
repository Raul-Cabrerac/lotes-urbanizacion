import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/api';
import type { Comision } from '../api/tiposOperaciones';
import { useSesion } from '../auth/Sesion';
import { Campo, Cargando, ContenedorTabla, Encabezado, Insignia, MensajeError, Vacio } from '../componentes/Basicos';
import { Paginacion } from '../componentes/Paginacion';
import { Tabla } from '../componentes/Tabla';
import { CONDICIONES_COMISION, type CondicionComision } from '../dominio';
import { ETIQUETA_CONDICION_COMISION } from '../utilidades/estados';
import { bs, fecha } from '../utilidades/formato';
import { useCambiosEnVivo } from '../utilidades/useCambiosEnVivo';
import { useDatos } from '../utilidades/useDatos';
import { useListadoPaginado } from '../utilidades/useListadoPaginado';

/**
 * Comisiones de los asesores según la condición de pago (docs/DECISIONES.md §24). El administrador
 * ve las de todos y puede filtrar por asesor; el asesor ve solo las suyas (lo limita el backend).
 */
export function Comisiones() {
  const { puede } = useSesion();
  // Solo el administrador lista los usuarios, y solo él ve las comisiones de otros asesores.
  const veTodos = puede('usuarios:gestionar');
  const [condicion, setCondicion] = useState<CondicionComision | ''>('');
  const [asesorId, setAsesorId] = useState<number | ''>('');
  const { datos: usuarios } = useDatos(async () => (veTodos ? api.usuarios.listar() : []), [veTodos]);
  const asesores = usuarios?.filter((u) => u.rol !== 'CLIENTE') ?? [];
  const { datos: pagina, error, cargando, recargar, cambiarPagina } = useListadoPaginado(
    (paginacion) => api.comisiones.listarPagina({ condicion, asesorId }, paginacion),
    [condicion, asesorId],
  );
  // Lo ganado cambia con cada venta, reserva o pago (también si se anulan).
  useCambiosEnVivo(['ventas', 'reservas', 'pagos'], recargar);
  const comisiones = pagina?.elementos;

  return (
    <div className="pagina">
      <Encabezado
        titulo={veTodos ? 'Comisiones de los asesores' : 'Mis comisiones'}
        subtitulo="El % lo fija el administrador en Configuración y queda fijo al vender o reservar. En cuotas se gana a medida que se cobra."
      />
      <div className="filtros-fila">
        <Campo etiqueta="Condición de pago">
          <select value={condicion} onChange={(e) => setCondicion(e.target.value as CondicionComision | '')} data-testid="comisiones-filtro-condicion">
            <option value="">Todas</option>
            {CONDICIONES_COMISION.map((valor) => (
              <option key={valor} value={valor}>
                {ETIQUETA_CONDICION_COMISION[valor]}
              </option>
            ))}
          </select>
        </Campo>
        {veTodos && (
          <Campo etiqueta="Asesor">
            <select value={asesorId} onChange={(e) => setAsesorId(e.target.value ? Number(e.target.value) : '')} data-testid="comisiones-filtro-asesor">
              <option value="">Todos los asesores</option>
              {asesores.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>
          </Campo>
        )}
      </div>
      <MensajeError mensaje={error} />
      {cargando && !pagina && <Cargando />}
      {pagina && (
        <div className="indicadores">
          <div className="indicador">
            <span>Comisiones (sin las anuladas)</span>
            <strong data-testid="comisiones-total">{bs(pagina.resumen.total)}</strong>
          </div>
          <div className="indicador">
            <span>Ganado</span>
            <strong className="monto-verde" data-testid="comisiones-ganada">{bs(pagina.resumen.ganada)}</strong>
          </div>
          <div className="indicador">
            <span>Por ganar</span>
            <strong data-testid="comisiones-pendiente">{bs(pagina.resumen.pendiente)}</strong>
          </div>
          <div className="indicador">
            <span>Operaciones con comisión</span>
            <strong data-testid="comisiones-cantidad">{pagina.total}</strong>
          </div>
        </div>
      )}
      {comisiones && (
        <ContenedorTabla etiqueta="Comisiones">
          <TablaComisiones comisiones={comisiones} mostrarAsesor={veTodos} />
        </ContenedorTabla>
      )}
      {pagina && pagina.total > 0 && <Paginacion pagina={pagina} onCambiar={cambiarPagina} />}
    </div>
  );
}

function TablaComisiones({ comisiones, mostrarAsesor }: { comisiones: Comision[]; mostrarAsesor: boolean }) {
  if (comisiones.length === 0) {
    return <Vacio>No hay comisiones. Aparecen las ventas y reservas registradas con un % de comisión.</Vacio>;
  }
  return (
    <Tabla
      testid="tabla-comisiones"
      filas={comisiones}
      clave={(c) => c.id}
      atributosFila={(c) => ({
        'data-testid': `fila-comision-${c.origen === 'VENTA' ? 'venta' : 'reserva'}-${c.lote.codigo}`,
        'data-estado': c.estado,
      })}
      columnas={[
        { titulo: 'Fecha', celda: (c) => fecha(c.fecha) },
        { titulo: 'Lote', celda: (c) => <strong className="codigo">{c.lote.codigo}</strong> },
        { titulo: 'Cliente', celda: (c) => c.cliente.nombreCompleto },
        mostrarAsesor && { titulo: 'Asesor', celda: (c) => <span data-testid="comision-asesor">{c.asesor.nombre}</span> },
        {
          titulo: 'Condición',
          celda: (c) => (
            <div data-testid="comision-condicion">
              {ETIQUETA_CONDICION_COMISION[c.condicion]}
              {c.entidadFinanciera && <div className="texto-suave pequeno">{c.entidadFinanciera}</div>}
            </div>
          ),
        },
        {
          titulo: 'Base',
          clase: 'numero',
          celda: (c) => (
            <div>
              {bs(c.base)}
              <div className="texto-suave pequeno">{c.origen === 'VENTA' ? 'precio pactado' : 'anticipo'} × {c.porcentaje} %</div>
            </div>
          ),
        },
        { titulo: 'Comisión', clase: 'numero', celda: (c) => <span data-testid="comision-total">{bs(c.total)}</span> },
        { titulo: 'Ganado', clase: 'numero', celda: (c) => <span data-testid="comision-ganada">{bs(c.ganada)}</span> },
        { titulo: 'Por ganar', clase: 'numero', celda: (c) => <span data-testid="comision-pendiente">{bs(c.pendiente)}</span> },
        { titulo: 'Estado', celda: (c) => <Insignia estado={c.estado} /> },
        {
          titulo: '',
          celda: (c) =>
            c.origen === 'VENTA' ? (
              <Link className="boton boton-chico" to={`/ventas/${c.operacionId}`} data-testid={`comision-ver-venta-${c.lote.codigo}`}>
                Plan de pagos
              </Link>
            ) : null,
        },
      ]}
    />
  );
}
