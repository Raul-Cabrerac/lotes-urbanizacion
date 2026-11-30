import { useState, type FormEvent } from 'react';
import { api } from '../api/api';
import { useAvisos } from '../componentes/Avisos';
import { Campo, Cargando, Encabezado, MensajeError } from '../componentes/Basicos';
import {
  CLAVES_CONFIGURACION,
  DEFINICION_CONFIGURACION,
  type ClaveConfiguracion,
  type Configuracion as ValoresNegocio,
} from '../dominio';
import { useCambiosEnVivo } from '../utilidades/useCambiosEnVivo';
import { useDatos } from '../utilidades/useDatos';
import { useEnvio } from '../utilidades/useEnvio';

/** Lo que muestra cada campo del formulario (texto, porque el usuario puede dejarlo a medio escribir). */
type Textos = Partial<Record<ClaveConfiguracion, string>>;

/** 'porcentajeMinimoAnticipo' -> 'porcentaje-minimo-anticipo', para el data-testid del campo. */
function testidDeClave(clave: ClaveConfiguracion): string {
  return `configuracion-${clave.replace(/[A-Z]/g, (letra) => `-${letra.toLowerCase()}`)}`;
}

function aTextos(valorDe: (clave: ClaveConfiguracion) => number): Textos {
  const textos: Textos = {};
  for (const clave of CLAVES_CONFIGURACION) textos[clave] = String(valorDe(clave));
  return textos;
}

/**
 * Valores clave del negocio que fija el administrador (docs/DECISIONES.md §20). El formulario se
 * arma con la tabla del dominio: un valor nuevo allí aparece aquí sin tocar esta pantalla.
 */
export function Configuracion() {
  const { datos, error, setDatos, recargar } = useDatos(() => api.configuracion.obtener(), []);
  const [editando, setEditando] = useState(false);
  useCambiosEnVivo(['configuracion'], recargar, editando);

  return (
    <div className="pagina">
      <Encabezado
        titulo="Configuración"
        subtitulo="Valores clave del negocio. Un cambio rige para las operaciones nuevas, no para las ya registradas."
      />
      <MensajeError mensaje={error} />
      {!datos && !error && <Cargando />}
      {datos && (
        <FormularioConfiguracion
          key={JSON.stringify(datos)}
          inicial={datos}
          onCambioPendiente={setEditando}
          onGuardado={(guardada) => {
            setEditando(false);
            setDatos(guardada);
          }}
        />
      )}
    </div>
  );
}

function FormularioConfiguracion({
  inicial,
  onCambioPendiente,
  onGuardado,
}: {
  inicial: ValoresNegocio;
  onCambioPendiente: (pendiente: boolean) => void;
  onGuardado: (configuracion: ValoresNegocio) => void;
}) {
  const [textos, setTextos] = useState(() => aTextos((clave) => inicial[clave]));
  const avisos = useAvisos();
  const { enviar, enviando, error } = useEnvio();

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    const cambios: Partial<ValoresNegocio> = {};
    for (const clave of CLAVES_CONFIGURACION) cambios[clave] = Number(textos[clave]);
    void enviar(async () => {
      const guardada = await api.configuracion.actualizar(cambios);
      avisos.exito('Se guardó la configuración.');
      onGuardado(guardada);
    });
  };

  return (
    <form onSubmit={guardar} className="tarjeta formulario formulario-configuracion" data-testid="formulario-configuracion">
      {CLAVES_CONFIGURACION.map((clave) => {
        const d = DEFINICION_CONFIGURACION[clave];
        return (
          <Campo
            key={clave}
            etiqueta={`${d.etiqueta} (${d.unidad})`}
            ayuda={`Entre ${d.minimo} y ${d.maximo} ${d.unidad}. Por defecto: ${d.porDefecto}.`}
          >
            <input
              type="number"
              min={d.minimo}
              max={d.maximo}
              step={d.decimales === 0 ? 1 : 0.01}
              required
              value={textos[clave] ?? ''}
              onChange={(e) => {
                onCambioPendiente(true);
                setTextos((actuales) => ({ ...actuales, [clave]: e.target.value }));
              }}
              data-testid={testidDeClave(clave)}
            />
          </Campo>
        );
      })}
      <MensajeError mensaje={error} />
      <div className="modal-pie">
        <button
          type="button"
          className="boton"
          onClick={() => {
            onCambioPendiente(true);
            setTextos(aTextos((clave) => DEFINICION_CONFIGURACION[clave].porDefecto));
          }}
          data-testid="configuracion-restablecer"
        >
          Valores por defecto
        </button>
        <button type="submit" className="boton boton-primario" disabled={enviando} data-testid="configuracion-guardar">
          {enviando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}
