# Decisiones técnicas

Cada decisión indica qué se eligió, qué alternativas había y por qué. Es material para la defensa
oral: cualquier integrante debe poder explicarla. Una decisión nueva se agrega aquí en el mismo
pull request que la introduce.

## 1. Mapa: Google Maps con polígonos dibujados sobre la imagen satelital

- **Elegido:** Google Maps (Maps JavaScript API) cargado con `@googlemaps/js-api-loader`, vista
  satelital con calles. Los lotes se marcan dibujando polígonos directamente sobre el terreno.
- **Alternativas:** Leaflet con OpenStreetMap y el plugin Geoman (la versión anterior del proyecto).
- **Por qué:**
  - La imagen satelital de Google permite ver los terrenos reales y dibujar los lotes encima,
    que es lo que pide la consigna (§4: dibujar y editar polígonos en el mapa).
  - El dibujo es propio y corto (`HerramientaDibujo.tsx`): clic por vértice, "imán" que pega el
    clic al vértice de un lote vecino (los lotes quedan contiguos, sin huecos) y cierre en el primer
    punto. La herramienta de dibujo de Google (DrawingManager) está obsoleta.
  - La edición de forma usa los polígonos editables de Google: se arrastran los vértices.
  - Google dibuja los polígonos en un canvas, sin elementos HTML. Para que los E2E encuentren cada
    lote, una etiqueta HTML sobre el polígono lleva `data-testid="poligono-<código>"` y
    `data-estado` (`capaHtml.ts`).
- **Costo:** la clave necesita un proyecto de Google Cloud con facturación, pero el uso del
  proyecto queda dentro del cupo gratuito. Sin clave el mapa funciona en modo desarrollo (ver
  `docs/GOOGLE_MAPS.md`).

## 2. Base de datos: PostgreSQL en Neon

- **Elegido:** PostgreSQL en Neon (región São Paulo) con el driver node-postgres (`pg`) y un pool.
- **Alternativas:** PostgreSQL instalado en cada máquina o en Docker; el driver serverless de Neon.
- **Por qué:**
  - Es PostgreSQL real: `NUMERIC(14,2)` exacto para el dinero, `DATE` para las fechas, `JSONB`
    para la geometría, claves foráneas, CHECK, índices únicos parciales y bloqueo de filas. Cubre
    la persistencia, las transacciones atómicas y la consistencia de la consigna (§11).
  - No hay nada que instalar: el grupo comparte el proyecto de Neon y cada uno trabaja en su rama.
  - Neon recomienda `pg` con pool para un servidor Node que corre todo el tiempo. `DATABASE_URL`
    pasa por el pooler y la usa la aplicación; `DATABASE_URL_UNPOOLED` es directa y se usa para
    las migraciones.
- **Pruebas sin red:** las pruebas de integración y el modo pruebas de los E2E usan PGlite, el
  mismo motor de PostgreSQL compilado a WebAssembly, en memoria. Mismo SQL y mismos repositorios,
  sin credenciales ni latencia, y sin tocar Neon. `abrirBaseDeDatos` elige: con URL usa Neon, sin
  URL usa la base en memoria.

## 3. Concurrencia: dos barreras contra la reserva duplicada (consigna §7)

1. **Transacción con UPDATE condicional** (`RepositorioLotesSql.cambiarEstadoSi`). El lote cambia
   de estado solo si sigue en el estado esperado:
   `UPDATE lotes SET estado = 'RESERVADO' WHERE id = $1 AND estado = 'DISPONIBLE'`. Si dos
   peticiones llegan a la vez, PostgreSQL bloquea la fila: la segunda espera, vuelve a evaluar el
   `WHERE`, afecta 0 filas y el servicio responde 409 `LOTE_NO_DISPONIBLE`.
2. **Índices únicos parciales:** un lote no puede tener dos reservas `ACTIVA` ni dos ventas
   `VIGENTE`. Si algo se saltara la primera barrera, PostgreSQL rechaza el duplicado.

Se comprobó contra Neon con reservas y ventas simultáneas sobre el mismo lote: una recibe 201 y la
otra 409.

**Cierres condicionados y orden de bloqueo.** Lo mismo vale para cerrar una operación: cancelar,
vencer o convertir una reserva y anular una venta o un pago son `UPDATE` condicionales
(`... WHERE id = $1 AND estado = 'ACTIVA'`). Si otra operación cerró la fila un instante antes, se
responde 409 (`RESERVA_NO_ACTIVA`, `LOTE_NO_DISPONIBLE`, `VENTA_NO_VIGENTE`, `PAGO_YA_ANULADO`) en
vez de pisar su resultado; por ejemplo, una reserva convertida en venta no puede quedar luego como
CANCELADA. Además, toda operación que cambia varias tablas respeta un orden global acíclico de
bloqueos (`proyectos -> lotes`, `reservas -> lotes`, `ventas -> lotes / pagos`) para que dos
transacciones no se esperen mutuamente (deadlock), y `procesarVencidas` procesa cada reserva
expirada en orden determinista (`ORDER BY id`) y transacciones cortas independientes.

## 4. Arquitectura en capas con puertos

- **Elegido:** dominio, aplicación (servicios), infraestructura y HTTP, con las dependencias
  apuntando hacia el dominio. Los servicios reciben interfaces (`UnidadDeTrabajo`, `Reloj`,
  `Hasher`, `ServicioTokens`, `LectorKml`) por el constructor; `contenedor.ts` las conecta.
- **Por qué:** las reglas de negocio son funciones puras en `dominio/` que se prueban sin base de
  datos ni HTTP. Los servicios se prueban con dobles (`vi.fn()`) y la integración usa las
  implementaciones reales. Es lo que pide la consigna (§12: reglas reales, mocks cuando corresponde).
- **Sin ORM:** el SQL está escrito a mano, un archivo por repositorio. Es corto, se lee y se explica.

## 5. Reloj inyectado

- La fecha actual solo se obtiene en `RelojSistema`. Las pruebas usan `RelojFijo`.
- **Por qué:** el vencimiento de reservas, las cuotas vencidas y las fechas del cronograma dependen
  de hoy. Con un reloj fijo las pruebas son deterministas.

## 6. El saldo se calcula, no se guarda

- `resumirPlan` calcula el total pagado (suma de pagos VÁLIDOS), el saldo (precio pactado menos
  total pagado) y el estado de cada cuota (PENDIENTE, PAGADA o VENCIDA) cada vez que se consulta.
- **Por qué:** no hay dos fuentes de verdad que puedan desincronizarse. Anular un pago lo excluye
  de la suma y el saldo se corrige solo, conservando la trazabilidad (consigna §9).
- **Pagos simultáneos y anulación:** `PagoServicio.registrar` y `PagoServicio.anular` bloquean la fila de la venta
  (`RepositorioVentas.bloquearPorId`, `SELECT ... FOR UPDATE`) antes de validar el saldo o anular un pago. Si dos
  personas pagan la misma venta a la vez, la segunda espera, lee el saldo ya descontado y
  `validarPago` la rechaza si se pasa (`MONTO_EXCEDE_SALDO` o `CUOTA_YA_PAGADA`). Asimismo, si una
  venta ya fue `ANULADA` (o se anula concurrentemente), `PagoServicio.anular` rechaza anular sus
  pagos con `409 VENTA_NO_VIGENTE`. Sin el bloqueo
  las dos leían el mismo saldo, el total pagado podía superar el precio pactado y la venta quedaba
  respondiendo error 500. PGlite atiende una transacción a la vez, así que esta carrera solo se
  reproduce sobre PostgreSQL real (Neon).

## 7. Express 5, zod y errores con código

- Express 5 propaga al manejador de errores lo que lanzan las rutas `async`.
- zod valida la **forma** de los datos (400). Las **reglas** de negocio las valida el dominio
  (409 o 422). Cada validación existe una sola vez.
- Toda excepción lleva un `codigo` estable (`LOTE_NO_DISPONIBLE`, `MONTO_EXCEDE_SALDO`...). Las
  pruebas verifican el código, no el texto: el mensaje puede mejorar sin romper pruebas.

## 8. Geometría sin librerías externas

- `dominio/geometria.ts` valida el polígono y calcula la superficie (m²) y las medidas
  referenciales con fórmulas esféricas cortas. No depende de Turf ni de otra librería.
- Al terminar de dibujar, el frontend pide el cálculo al backend
  (`POST /api/lotes/analizar-geometria`) en vez de repetir la regla.

## 9. Frontend: React y Vite, sin estado global

- Cada página pide sus datos a la API y los vuelve a pedir después de cada operación: lo que se ve
  es siempre lo que está guardado.
- `data-testid` en todo control: es lo que permite E2E estables (consigna §14).

## 10. Pruebas: Vitest, Supertest y Playwright

- **Vitest** para unitarias e integración: rápido y con TypeScript nativo.
- **Supertest** llama a la app Express sin abrir un puerto (`crearApp` no hace `listen`).
- **Playwright** para E2E: espera automática, varios contextos de navegador (para E2E 03) y
  `getByTestId`.
- `npm run dev:pruebas` usa PostgreSQL en memoria y habilita `POST /api/pruebas/reiniciar`, para
  que cada E2E empiece desde los mismos datos.

**Por qué Playwright y no Cypress ni Selenium** (pregunta frecuente en la defensa):

- **Dos usuarios a la vez (E2E 03).** Playwright abre dos navegadores independientes en la misma
  prueba. Cypress, según su propia documentación, no puede controlar dos navegadores ni dos
  pestañas a la vez: el segundo asesor tendría que simularse llamando a la API.
- **Clics sobre el mapa (E2E 01).** Para dibujar un lote hay que hacer clic en coordenadas de
  Google Maps. Playwright manda eventos de mouse reales; Cypress los simula con JavaScript.
- **Menos configuración.** Playwright levanta la app antes de las pruebas (`webServer`), espera
  sola a que cada elemento esté listo y guarda una traza paso a paso cuando algo falla, todo
  gratis. Selenium necesita un driver por navegador y esperas escritas a mano.
- **Mismo estilo que Vitest:** TypeScript con `async/await` en los tres niveles.
- **A favor de Cypress:** su ejecutor interactivo con «viaje en el tiempo» es muy cómodo para
  depurar. Pesaron más los tres primeros puntos.

## 11. Origen del código

La base funcional (dominio, servicios, rutas y pantallas) viene de una primera versión hecha con
otro asistente. Se adaptó a Neon, se cambió el mapa a Google Maps y se reorganizó para cumplir las
convenciones del equipo (archivos cortos, sin `any` ni `!`, un repositorio por archivo).

## 12. Ubicación de las pruebas: cada nivel junto a lo que prueba

- **Elegido:**

  ```
  backend/tests/unitarias/     unitarias (§12): reglas del dominio y servicios con mocks
  backend/tests/integracion/   integración (§13): API + PostgreSQL en memoria
  backend/tests/apoyo/         ayudantes compartidos de las pruebas del backend
  e2e/tests/                   E2E (§14): el sistema completo en el navegador
  e2e/apoyo/                   inicio de sesión por rol y reinicio de los datos de prueba
  ```

  Cada nivel tiene su carpeta y su comando: `npm run test:unit`, `npm run test:integracion` y
  `npm run test:e2e`.
- **Alternativas:**
  1. Cada prueba unitaria junto a su archivo de código (`src/dominio/lote.test.ts`), como estaba
     configurado al principio.
  2. Una carpeta `tests/` en la raíz del repositorio, con subcarpetas por nivel y por parte
     (`tests/unitarias/backend/`, `tests/integracion/frontend/`...).
- **Por qué:**
  - **Una prueba vive junto a lo que prueba.** Las unitarias y las de integración prueban una sola
    parte del sistema, el backend, así que van dentro de `backend/`. El E2E prueba el sistema
    completo (navegador, interfaz, API y base de datos), no pertenece a ninguna parte y por eso
    tiene su propia carpeta en la raíz.
  - `backend/`, `frontend/` y `e2e/` son paquetes independientes (npm workspaces), cada uno con
    sus dependencias, su configuración de TypeScript (Node o navegador) y su Vitest. Dentro de su
    paquete, las pruebas funcionan con la configuración que ya existe, con imports cortos y con la
    cobertura midiendo `src/` sin pasos extra. La carpeta en la raíz (alternativa 2) exigía un
    cuarto paquete, dos configuraciones de TypeScript, forzar la cobertura sobre código de otro
    paquete e imports como `../../../backend/src/...`: más configuración y más riesgo de errores
    entre cuatro personas, sin aportar nada a lo que evalúa la consigna.
  - Frente a la alternativa 1, separar `tests/unitarias/` de `src/` deja una carpeta por nivel y
    por responsable, no mezcla pruebas con código de producción y se muestra con claridad en la
    defensa.
- **Sin pruebas de integración del frontend.** Las pruebas de integración de la consigna (§13)
  son de API y base de datos: persistir, recuperar, rechazar, permisos. Las reglas de negocio
  están en el backend y el frontend no las repite (`docs/CONVENCIONES.md` §4). La interfaz se
  prueba con los E2E (§14), que la usan como una persona. Las unitarias del frontend (funciones
  puras, como el color de cada estado del lote) son opcionales y solo se escriben si §12 ya está
  completo.

## 13. Organización del equipo: un nivel de prueba por persona

- **Elegido:** cada integrante es dueño de un nivel de prueba, sin rotación: Laura las unitarias,
  Raul y Luciana la integración (repartida por recurso: cada archivo tiene un solo dueño) y Mario
  los E2E junto con las mejoras de la interfaz. El detalle está en `AGENTS.md` §6.
- **Alternativas:** cada integrante con un módulo de negocio y sus tres niveles de prueba; rotar
  las responsabilidades cada semana.
- **Por qué:**
  - Cada carpeta, o cada archivo en el caso de integración, tiene un solo dueño: nadie edita las
    pruebas de otro y no hay conflictos al integrar los cambios.
  - Cada uno aprende a fondo una herramienta: Vitest con mocks, Supertest con base de datos o
    Playwright.
  - La interfaz y los E2E quedan en las mismas manos: quien cambia la vista es quien mantiene las
    pruebas que dependen de ella. La interfaz se termina antes de escribir los E2E y desde ese
    momento se congela.
  - Para que todos puedan explicar los tres niveles en la defensa, cada pull request lo revisa
    alguien de otro nivel.
- **Cambio del 2026-11-21:** el docente dejó de evaluar las pruebas de integración y pidió una
  cobertura mínima de 80 % del backend. Como Mario ya había terminado la interfaz y los E2E no
  estaban empezados, Raul tomó los E2E (Mario los valida) y Laura y Luciana se repartieron las
  unitarias por carpeta: Luciana `dominio/`, Laura `servicios/`. Las pruebas de integración que ya
  existían se mantienen en el CI. El detalle está en `AGENTS.md` §6.

## 14. Una sola fuente para las reglas que cruzan capas

- **Estado:** propuesta en la rama `dev`, pendiente del acuerdo del grupo (`AGENTS.md` §7.8).
  `main` no cambia hasta que se apruebe.
- **Elegido:**
  - Cada entidad declara su máquina de estados como una tabla de operaciones en su módulo del
    dominio (`OPERACIONES_LOTE`, `OPERACIONES_RESERVA`, `OPERACIONES_VENTA`, `OPERACIONES_PAGO`,
    `OPERACIONES_PROYECTO`, con `admite` de `dominio/transiciones.ts`). La leen las validaciones,
    el único UPDATE condicional de los repositorios (`transicionarSi` en `consultas.ts`) y los
    botones de la interfaz.
  - El frontend importa de `backend/src/dominio` (es código puro) los tipos, las listas de
    estados, los límites y las reglas de qué operación admite cada registro, en vez de copiarlos.
  - Una reserva vencida se cierra en su propia transacción antes de reservar, vender o cancelar
    (`vencerReserva` y `vencerReservaDelLote`), además de en cada petición. Las operaciones ya no
    tienen casos especiales para el vencimiento.
  - Los códigos de error forman un catálogo tipado (`CODIGOS_ERROR` en `dominio/errores.ts`):
    cada código tiene un solo tipo y el tipo decide el estado HTTP.
  - Lo que ve cada rol (los estados de proyecto visibles, las operaciones de un cliente) se decide en
    `dominio/permisos.ts`.
  - Los errores de PostgreSQL se traducen en un solo lugar, `crearConsultas` en
    `infraestructura/bd/repositorios/consultas.ts`: cada restricción única tiene su código del
    catálogo, y `http/` ya no conoce los códigos de PostgreSQL.
  - Los datos demo se cargan por los servicios, así que pasan a `backend/src/datosDemo.ts`, junto
    a la raíz de composición; el vaciado SQL queda en `infraestructura/bd/baseDeDatos.ts`.
- **Alternativas:** dejar las reglas repetidas en cada capa; que la API devuelva las acciones
  permitidas de cada recurso; un paquete compartido de tipos entre backend y frontend.
- **Por qué:**
  - Un cambio de regla tocaba hasta cinco lugares (dominio, servicio, SQL, interfaz y
    documentación) sin que nada avisara si uno quedaba atrás. Ahora toca uno.
  - Importar el dominio no agrega dependencias ni configuración: no hay `rootDir` y Vite sirve
    archivos del workspace. Que la API devolviera las acciones habría cambiado todas las
    respuestas y la documentación de `docs/API.md`.
  - Con el vencimiento en su propia transacción, el lote ya liberado es un hecho guardado antes
    de que empiece la operación, en vez de un caso que cada operación debía recordar.

## 15. Reglas de producto aclaradas por el grupo

- **Contexto:** al reordenar el código (§14) quedaron preguntas que el código no respondía. El
  grupo las decidió así (2026-11-18):
- **Decisión:**
  - **Un lote inconsistente no frena el vencimiento de reservas.** `procesarVencidas` corre antes
    de cada petición. Si una reserva vencida apunta a un lote que ya no está RESERVADO, esa reserva
    se omite, se avisa en el log y las demás vencen; operar sobre ese lote sí responde 409
    `LOTE_MODIFICADO`. Antes, un solo lote así hacía responder 409 a toda la API.
  - **El resumen por manzano muestra los lotes BLOQUEADOS.** El administrador puede retirar un lote
    de la venta por cualquier motivo, y el resumen tiene que sumar el total.
  - **Cada pantalla exige el permiso de lo que muestra y opera, no el de su nombre.** `/ventas` es
    la mesa de trabajo de quien vende y cobra, así que exige `ventas:registrar`; el cliente ve sus
    ventas en su portal y abre su detalle (`/ventas/:id`, `ventas:ver`). El mapa
    `/proyectos/:id` opera lotes, así que exige `lotes:ver`. Cada línea de
    `frontend/src/rutas.ts` lleva su razón.
  - **Los valores iniciales de los formularios son sugerencias, no reglas:** 7 días de reserva y,
    en la venta, modalidad financiada, cuota inicial del 20 % y 12 cuotas. El backend no los exige y
    las pruebas no los tratan como reglas. Están con nombre en `ModalReserva.tsx` y
    `ModalVenta.tsx`; los días de la reserva los fija ahora el administrador (§20).
- **Por qué:** son reglas del negocio. Escritas aquí y junto al código, nadie tiene que adivinar
  si un valor es una regla o un descuido, ni volver a preguntarlo.

## 16. «Crédito financiado»: el nombre visible de la venta financiada

> **Reemplazada por §24 (2026-11-29).** El crédito financiado es ahora una modalidad propia
> (`CREDITO_BANCARIO`), con la entidad que financia, y `FINANCIADO` se muestra como «En cuotas».

- **Contexto:** al revisar el proyecto, el docente pidió (2026-11-21) que las modalidades de pago
  incluyan el «crédito financiado».
- **Elegido:** la modalidad `FINANCIADO` se muestra como «Crédito financiado» en todas las
  pantallas. Es una sola línea, `ETIQUETA_MODALIDAD` en `frontend/src/utilidades/estados.ts`. No
  cambian el valor `FINANCIADO`, la base de datos, la API ni los `data-testid`.
- **Alternativas:** agregar una tercera modalidad distinta (por ejemplo, un crédito bancario).
  Habría que definir una regla que la consigna no tiene y tocar más de 20 archivos, con una
  migración nueva.
- **Por qué:** la consigna (§9) define dos modalidades, al contado o financiada, y la financiada ya
  es un crédito directo de la empresa: cuota inicial, cuotas mensuales, cronograma, pagos y saldo.
  Cambiar el nombre cumple el pedido sin riesgo, y los E2E no dependen de ese texto.

## 17. Los lotes de un proyecto no se superponen

- **Contexto:** al probar la aplicación (2026-11-25) se pudo dibujar un lote encima de otro y
  publicar el proyecto. La consigna (§11) pide «geometrías válidas», y hasta entonces cada
  polígono se validaba solo, sin compararlo con los demás lotes.
- **Elegido:** un lote no puede ocupar terreno de otro lote del mismo proyecto.
  - Dos lotes pueden compartir un lado o una esquina. Se rechaza cuando la superficie que comparten
    supera 1 m² (`SUPERPOSICION_TOLERADA_M2`): ese margen cubre el redondeo de las coordenadas y la
    imprecisión de dibujar a mano dos lotes vecinos.
  - La regla está en `dominio/superposicion.ts` (`validarSinSuperposicion`, código
    `LOTE_SUPERPUESTO`, 409). Se aplica al crear un lote, al editar su forma y al importar un KML;
    en el KML se informa dentro de `KML_CON_ERRORES` y sigue siendo todo o nada.
  - La superficie compartida se calcula sin librerías (§8): cada polígono se parte en triángulos
    y los triángulos se recortan entre sí (algoritmo de Sutherland-Hodgman). Sirve también para
    lotes con entrantes, como uno en forma de L.
- **Fuera del alcance:**
  - Los lotes que ya estaban superpuestos no se tocan: la regla se aplica a lo que se crea o
    cambia de forma desde ahora.
  - No se compara con el perímetro del proyecto ni con lotes de otros proyectos.
  - Si dos administradores crean a la vez dos lotes superpuestos, no se bloquean entre sí: crear
    un lote no es una de las operaciones críticas de la consigna (§7).
- **Alternativas:** la extensión PostGIS de PostgreSQL o una librería como Turf.js. Las dos agregan
  una herramienta nueva y sacan la regla del dominio, donde hoy se prueba con unitarias.
- **Por qué:** en la realidad dos lotes no ocupan el mismo terreno, y venderlos así sería vender
  dos veces la misma tierra. La interfaz no cambia: el rechazo se muestra donde ya se mostraban
  los errores del lote.

## 18. La reserva exige un anticipo

- **Contexto:** al revisar el proyecto, el docente observó (2026-11-25) que reservar un lote debía
  tener un anticipo o cobro: hasta entonces reservar era gratis. La consigna (§7) no menciona dinero
  en la reserva.
- **Elegido:**
  - Al reservar, el cliente paga un anticipo. Es obligatorio: al menos el 10 % del precio del lote
    (`PORCENTAJE_MINIMO_ANTICIPO`) y menor a ese precio. La regla es `validarAnticipo` en
    `dominio/reserva.ts` (`ANTICIPO_INVALIDO`, `ANTICIPO_INSUFICIENTE`, `ANTICIPO_EXCEDE_PRECIO`).
    Se guarda en la reserva junto con su método de pago (migración `002_anticipo_reserva.sql`).
  - Si el lote se vende a ese cliente, el anticipo cuenta como parte de lo que se cobra al firmar:
    el pago al contado o la cuota inicial. En el historial quedan dos pagos sobre esa cuota: el
    anticipo, con la fecha y el asesor de la reserva, y el resto. El total pagado y el saldo se
    calculan igual que antes (§6).
  - El anticipo no puede superar lo que se cobra al firmar (`descontarAnticipo` en
    `dominio/venta.ts`; `ANTICIPO_EXCEDE_COBRO_AL_FIRMAR`): en una venta financiada, la cuota
    inicial debe ser al menos el anticipo.
  - El formulario propone el mínimo, que calcula con la misma función del dominio
    (`anticipoMinimo`), y lo muestra como ayuda.
- **Fuera del alcance:** si la reserva se cancela o vence, el anticipo queda registrado en la
  reserva como constancia. El sistema no gestiona su devolución ni su retención.
- **Reservas anteriores al cambio:** quedan con anticipo 0 y se venden como antes.
- **Alternativas:** solo registrar el monto, sin efecto en la venta (dejaba sin respuesta qué pasa
  con ese dinero); o una tabla aparte de cobros de reserva (más tablas y pantallas para lo mismo).
- **Por qué:** una reserva sin costo, o con un monto simbólico, permite apartar lotes sin
  compromiso; por eso el mínimo del 10 %. Descontar el anticipo al
  firmar evita cobrarlo dos veces y no cambia el cálculo del saldo, que es lo más probado del
  sistema.

## 19. Listados paginados

- **Contexto:** después de la defensa (2026-11-25), el docente pidió paginación. Hasta entonces
  cada listado traía todos sus registros. La consigna (§10, «Historial y consultas») pide
  consultar reservas, ventas y clientes, pero no dice cómo mostrarlos.
- **Elegido:**
  - Se paginan los listados que crecen sin límite: proyectos, clientes, reservas, ventas y
    usuarios. Las rutas aceptan `?pagina=&porPagina=` (10 por defecto, 100 como máximo) y
    responden `{ elementos, pagina, porPagina, total, totalPaginas }` (`docs/API.md` §1).
  - La paginación se hace en la base de datos: un `COUNT` con los mismos filtros da el total y
    `LIMIT`/`OFFSET` traen solo la página (`consultarPagina` en `consultas.ts`). El orden termina
    en el id, para que ninguna fila se repita ni se salte entre dos páginas.
  - Los cálculos (`calcularDesplazamiento`, `armarPagina`) son puros y están en
    `dominio/paginacion.ts`. El frontend usa las mismas constantes por `frontend/src/dominio.ts`
    (§14).
  - Es compatible con lo anterior: sin `pagina` ni `porPagina`, la ruta responde la lista
    completa, como antes. Así no cambian los selectores de cliente y de proyecto, el portal ni las
    pruebas que ya existían.
  - En pantalla, debajo de cada tabla: «Mostrando 1–10 de 23», «Por página» y Anterior /
    Siguiente. Al cambiar un filtro se vuelve a la página 1.
- **Fuera del alcance:** el mapa no se pagina: necesita todos los lotes del proyecto para
  dibujarlos. Su lista lateral se pagina en el navegador (§21).
- **Alternativas:**
  - Paginar en memoria, recortando la lista ya traída. Es más simple, pero igual lee la tabla
    entera en cada consulta.
  - Paginar por cursor («los 10 siguientes después del id X»). Rinde mejor con millones de filas,
    pero no permite saltar a una página ni mostrar «Página 2 de 5».
- **Por qué:** con `LIMIT`/`OFFSET`, la base solo envía las filas que se muestran. Responder igual
  que antes cuando no se pide una página evita tocar las pantallas y pruebas que no la necesitan.

## 20. Configuración del administrador

- **Contexto:** junto con los pedidos del docente posteriores a la defensa (2026-11-25), el grupo
  pidió que los valores clave del negocio no queden fijos en el código: el administrador tiene que
  poder cambiarlos sin pedir una versión nueva.
- **Elegido:**
  - Pantalla **Configuración** (`/configuracion`, solo admin) con estos valores:
    - porcentaje mínimo del anticipo de la reserva (0 a 99 %, 10 % por defecto, §18);
    - días de vencimiento que propone el formulario de reserva (1 a 365, 7 por defecto, §15);
    - máximo de cuotas de una venta financiada (1 a 240, 240 por defecto);
    - desde §24, el % de comisión del asesor por venta al contado, en cuotas, con crédito
      financiado y por reserva (0 a 100 %, 0 por defecto).
  - Los rangos y los valores por defecto están una sola vez en `dominio/configuracion.ts`
    (`DEFINICION_CONFIGURACION`), con `validarConfiguracion` (código `CONFIGURACION_INVALIDA`, 422).
    El frontend arma el formulario a partir de esa definición, por `frontend/src/dominio.ts` (§14).
  - Se guarda en la tabla `configuracion` (migración `003_configuracion.sql`): una fila por cada
    valor que el administrador cambió, con quién y cuándo. Un valor sin fila usa su valor por
    defecto, así que una base nueva, o reiniciada por los E2E, arranca con los valores de siempre.
  - Las reglas del dominio reciben el valor como parámetro (`validarAnticipo`, `anticipoMinimo`,
    `generarPlanDePagos`), con el valor anterior por defecto. `ReservaServicio` y `VentaServicio`
    leen la configuración de `ConfiguracionServicio` (puerto `FuenteConfiguracion`); si no se les
    inyecta, usan los valores por defecto (`CONFIGURACION_FIJA`). Así las pruebas que ya existían
    no cambian.
  - `GET /api/configuracion` lo puede leer también el asesor (permiso `configuracion:ver`): los
    formularios de reserva y venta proponen el mínimo y avisan el máximo con el valor vigente.
    Cambiarla exige `configuracion:gestionar` (solo admin).
- **Fuera del alcance:** un cambio rige para las operaciones nuevas. Las reservas y ventas ya
  registradas no se recalculan.
- **Alternativas:** variables de entorno (exigen reiniciar el servidor y no las cambia el
  administrador) o una tabla genérica clave-valor sin rangos (se podría guardar cualquier cosa).
- **Por qué:** el administrador decide la política comercial sin tocar el código, y la validación
  sigue en el dominio, donde se prueba con unitarias.

## 21. Lista de lotes paginada y búsqueda de clientes en la API

- **Contexto:** hoy un proyecto tiene pocos lotes, pero puede llegar a tener cientos (2026-11-28).
  Con §19 quedaban dos lugares que traían todo: la lista lateral de lotes del mapa y el selector
  de cliente de los formularios de reserva y venta, que bajaba todos los clientes y filtraba en el
  navegador.
- **Elegido:**
  - **Lista de lotes:** el mapa sigue recibiendo todos los lotes (los dibuja todos), y la lista
    lateral muestra 50 por página con los mismos controles de §19. La página se recorta en el
    navegador con `paginarEnMemoria` (`dominio/paginacion.ts`): no hace falta otra petición,
    porque los lotes ya llegaron para el mapa. Al cambiar un filtro se vuelve a la página 1, y al
    elegir en el mapa un lote de otra página la lista salta a esa página (`paginaDelIndice`).
  - **Selector de cliente:** la búsqueda la hace la API (`GET /clientes?q=&pagina=1&porPagina=20`)
    mientras se escribe. La lista ofrece hasta 20 coincidencias y avisa cuántas hay en total
    (`<testid>-total`) para que se afine la búsqueda. El cliente elegido, o el recién registrado,
    sigue en la lista aunque una búsqueda posterior no lo traiga.
- **Fuera del alcance:** los filtros por cliente de Ventas y de Usuarios siguen con la lista
  completa: son filtros de consulta del administrador y del asesor, no formularios de cada venta.
- **Alternativas:** paginar los lotes en la API, como los demás listados. El mapa tendría que pedir
  la lista completa igual, así que serían dos peticiones para los mismos datos.
- **Por qué:** el mapa ya tiene los lotes en memoria y recortarlos es instantáneo; los clientes, en
  cambio, crecen sin límite y no hace falta bajarlos todos para elegir uno.

## 22. Actualización en vivo con WebSocket

- **Contexto:** el docente pidió (2026-11-25) que lo que hace un asesor (reservar, vender, cancelar)
  se vea en la pantalla de los demás sin recargar. Hasta entonces cada usuario veía el estado de
  cuando abrió la página, o pulsaba «Actualizar». La consigna (§7) pide que dos usuarios no
  reserven el mismo lote; eso ya lo garantiza el servidor (409) y no cambia.
- **Elegido:**
  - Un WebSocket en el mismo puerto de la API, en `/api/tiempo-real`, con la librería `ws` (única
    dependencia nueva, en el backend). El proxy de Vite lo reenvía (`ws: true`).
  - El servidor **avisa qué recurso cambió, no los datos**: `{ tipo: 'cambio', recurso: 'reservas' }`.
    Cada pantalla que lo escucha vuelve a pedir lo que muestra, por la API y con sus permisos: un
    cliente nunca recibe datos de otro por el WebSocket.
  - El aviso sale de un middleware (`http/middlewares/avisarCambios.ts`): cuando una petición que
    cambia datos termina bien, avisa el recurso de su ruta (`recursoCambiado` en
    `dominio/tiempoReal.ts`). Se avisa al terminar la respuesta, con la transacción ya confirmada.
    Las reservas que vencen también se avisan. Así ningún servicio cambió.
  - Autenticación: el primer mensaje del navegador es el token, que se valida igual que en cada
    petición (`AuthServicio.usuarioDesdeToken`). Sin token válido no se recibe nada y la conexión
    se cierra con 4401 (`TiempoRealServicio`).
  - En el navegador hay una sola conexión por pestaña, abierta mientras hay sesión
    (`frontend/src/api/tiempoReal.ts`). Si se corta, reintenta con esperas crecientes (1 s a
    30 s); al volver avisa «todo», porque pudo perderse algún cambio. La barra muestra «En vivo»
    (`en-vivo`).
  - Cada pantalla elige qué recursos la afectan (`useCambiosEnVivo`): el mapa, proyectos,
    reservas, ventas y su detalle, clientes, usuarios, reportes y el portal del cliente.
  - **Con un diálogo abierto la pantalla espera.** Mientras se reserva, se vende, se paga, se
    dibuja o se edita una forma, la pantalla no cambia debajo del usuario: el diálogo sigue con lo
    que vio y, si otro tomó el lote, la API responde 409 como antes. Al cerrar el diálogo se aplica
    el cambio pendiente.
- **Pruebas:** unitarias de `dominio/tiempoReal.ts` y de `TiempoRealServicio`; E2E 11 (el mapa y
  la lista de reservas se actualizan solos, y con el formulario abierto se espera). El E2E 03
  ahora abre los dos formularios de reserva antes de que el primero confirme: con la
  actualización en vivo, el segundo asesor ya no ve C-02 disponible si solo tiene el panel
  abierto, que es justamente lo que se buscaba.
- **Fuera del alcance:** con varias instancias del backend, cada una avisaría solo a sus
  conectados (haría falta un canal común, como Redis). Hoy corre una sola.
- **Alternativas:**
  - Consultar cada pocos segundos (polling): simple, pero llega tarde y multiplica las peticiones
    aunque nada cambie.
  - Server-Sent Events: no necesita librería, pero el navegador no puede mandar el token en un
    encabezado y habría que ponerlo en la URL.
  - Enviar los datos completos en el aviso: ahorraba una petición, pero obligaba a repetir en el
    WebSocket los permisos de cada rol.
- **Por qué:** el WebSocket avisa al instante y solo cuando algo cambió; avisar el recurso y no los
  datos mantiene una sola puerta de entrada a los datos, la API, con sus permisos y sus pruebas.

## 23. Exportar un proyecto a KML

- **Contexto:** el docente pidió (2026-11-25) que el KML funcione en los dos sentidos: cargar en el
  sistema lo dibujado en Google Earth (ya existía, consigna §4) y llevar a Google Earth lo que está
  en el sistema.
- **Elegido:**
  - Botón **Exportar KML** en la barra del mapa, para el administrador y el asesor (permiso
    `lotes:ver`; el asesor solo ve proyectos publicados, así que solo exporta esos). La ruta es
    `GET /api/proyectos/:id/lotes/exportar-kml` y el archivo se llama como el proyecto, sin tildes
    (`urbanizacion-los-jardines-del-urubo.kml`).
  - El archivo es el inverso exacto de la importación: un `<Placemark>` por lote con su código como
    nombre y en `<ExtendedData>` las mismas claves que lee `ImportacionKmlServicio` (`codigo`,
    `manzano`, `etapa`, `precio`, `superficie`, `dimensiones`), más el perímetro con `tipo=limite`.
    Así un KML exportado se vuelve a importar sin tocarlo (lo prueba el E2E 12).
  - Lo vacío no se escribe, y tampoco un precio 0 («sin precio»): al importar se usa el valor por
    defecto del formulario. El estado del lote va como dato informativo; al importar, todo lote
    nuevo empieza DISPONIBLE, porque las reservas y ventas no viajan en el archivo.
  - En Google Earth cada lote se pinta con el color de su estado (los mismos del mapa) y el
    perímetro solo con su borde.
  - Mismo diseño que la lectura: el servicio arma el contenido (`ExportacionKmlServicio`, con
    unitarias) y el puerto `EscritorKml` lo escribe (`infraestructura/kml/EscritorKmlXml.ts`),
    sin librerías nuevas.
- **Fuera del alcance:** clientes, reservas, ventas y pagos no se exportan: son datos personales y
  financieros que no hacen falta para ubicar lotes en Google Earth.
- **Alternativas:** exportar GeoJSON (Google Earth no lo abre directamente) o un KMZ comprimido
  (exige una librería de ZIP, y un proyecto de cientos de lotes pesa pocos cientos de KB).
- **Por qué:** con el mismo formato en los dos sentidos, un proyecto se puede revisar o corregir en
  Google Earth y volver a cargar, o copiar como base de otro proyecto.

## 24. Crédito financiado por una entidad y comisiones del asesor

- **Contexto:** el docente pidió (2026-11-25) que la venta admita el crédito de una entidad
  financiera (banco o cooperativa) y que el asesor cobre una comisión según la condición de pago:
  contado, cuotas, crédito financiado y reserva. El grupo respondió las dudas de la regla el
  2026-11-29.
- **Elegido, crédito financiado:**
  - Modalidad nueva `CREDITO_BANCARIO`, con el nombre de la entidad (`entidadFinanciera`,
    obligatoria, `ENTIDAD_FINANCIERA_REQUERIDA` 422, en `dominio/credito.ts`). `FINANCIADO` pasa a
    mostrarse «En cuotas» (reemplaza §16).
  - El plan tiene dos cuotas: la inicial que paga el cliente al firmar (puede ser 0) y una cuota
    «Desembolso del crédito» por el resto, que vence en la fecha indicada o un mes después. Cuando
    la entidad deposita, se registra como un pago más y el saldo llega a 0. Así el saldo sigue
    siendo precio pactado − pagos válidos (§6), sin tablas nuevas.
  - Migración `004_credito_y_comisiones.sql`: amplía el `CHECK` de la modalidad y agrega
    `ventas.entidad_financiera`.
- **Elegido, comisiones:**
  - El administrador fija cuatro % en Configuración (§20): contado, cuotas, crédito y reserva. Por
    defecto son 0: nadie cobra comisión hasta que el administrador lo decide.
  - El % vigente **se congela** en la venta o la reserva (`porcentaje_comision`, migración 004).
    Un cambio posterior rige solo para las operaciones nuevas.
  - La comisión no se guarda: se calcula, igual que el saldo (`dominio/comision.ts`):
    - **contado y crédito:** se gana entera cuando la venta queda saldada (al firmar, en el
      contado; cuando se registra el desembolso, en el crédito);
    - **cuotas:** se gana en proporción a lo cobrado (total × pagado ÷ precio pactado), truncado al
      centavo, hasta que la venta queda saldada;
    - **reserva:** el % del anticipo, ganado al reservar. Se mantiene aunque la reserva se cancele
      o venza (el anticipo ya se cobró) y, si la reserva se convierte en venta, se suma a la
      comisión de la venta;
    - **venta anulada:** su comisión queda ANULADA y no suma; un pago anulado deja de contar.
  - Pantalla **Comisiones** (`GET /api/comisiones`, permiso `comisiones:ver`): el administrador ve
    las de todos y filtra por asesor; el asesor ve solo las suyas (`asesorDelAlcance` en
    `dominio/permisos.ts`, aplicado en el servicio aunque pida otro `asesorId`). El asesor entra
    desde el menú; el administrador, desde Reportes, para no agregar un octavo enlace a su barra.
    Las operaciones con 0 % no aparecen.
- **Fuera del alcance:** liquidar o pagar las comisiones (marcar que ya se le pagaron al asesor) y
  el plan de cuotas que la entidad cobra al cliente: eso queda entre el cliente y la entidad.
- **Alternativas:** guardar la comisión en una tabla al vender (habría que recalcularla con cada
  pago o anulación) o modelar el crédito como venta al contado con una nota (el saldo llegaría a 0
  antes de que la entidad pague).
- **Por qué:** calcular la comisión con los pagos válidos la mantiene siempre al día, sin
  sincronizar nada, y la regla queda en el dominio, donde se prueba con unitarias.
