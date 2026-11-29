/**
 * Rutas de la API REST. Cada ruta: autoriza por permiso, valida la forma de
 * los datos (zod) y delega en un servicio. No hay lógica de negocio aquí.
 *
 * Los listados (GET /) aceptan ?pagina=&porPagina=: con alguno de los dos responden una página
 * ({ elementos, pagina, porPagina, total, totalPaginas }); sin ninguno, la lista completa.
 */
import { Router } from 'express';
import type { Servicios } from '../contenedor';
import { autorizar, usuarioDe } from './middlewares/seguridad';
import { POR_PAGINA_POR_DEFECTO } from '../dominio/paginacion';
import { esquemas, leerId, leerPaginacion, parsear } from './validacion';

export function rutasAuth(s: Servicios): Router {
  const r = Router();
  r.post('/login', async (req, res) => {
    const { email, password } = parsear(esquemas.login, req.body);
    res.json(await s.auth.iniciarSesion(email, password));
  });
  return r;
}

export function rutasProyectos(s: Servicios): Router {
  const r = Router();
  r.get('/', autorizar('proyectos:ver'), async (req, res) => {
    const paginacion = leerPaginacion(req.query);
    const usuario = usuarioDe(req);
    res.json(paginacion ? await s.proyectos.listarPagina(usuario, paginacion) : await s.proyectos.listar(usuario));
  });
  r.post('/', autorizar('proyectos:gestionar'), async (req, res) => {
    res.status(201).json(await s.proyectos.crear(parsear(esquemas.proyecto, req.body)));
  });
  r.get('/:id', autorizar('proyectos:ver'), async (req, res) => {
    res.json(await s.proyectos.obtener(leerId(req.params.id), usuarioDe(req)));
  });
  r.put('/:id', autorizar('proyectos:gestionar'), async (req, res) => {
    res.json(await s.proyectos.actualizar(leerId(req.params.id), parsear(esquemas.proyectoEdicion, req.body)));
  });
  r.put('/:id/limite', autorizar('proyectos:gestionar'), async (req, res) => {
    res.json(await s.proyectos.definirLimite(leerId(req.params.id), parsear(esquemas.geometria, req.body).geometria ?? null));
  });
  r.post('/:id/publicar', autorizar('proyectos:gestionar'), async (req, res) => {
    res.json(await s.proyectos.publicar(leerId(req.params.id)));
  });

  // Lotes de un proyecto
  r.get('/:id/lotes', autorizar('lotes:ver'), async (req, res) => {
    const { q, ...filtros } = parsear(esquemas.filtrosLotes, req.query);
    res.json(await s.lotes.listar(leerId(req.params.id), { ...filtros, busqueda: q }, usuarioDe(req)));
  });
  r.post('/:id/lotes', autorizar('lotes:gestionar'), async (req, res) => {
    res.status(201).json(await s.lotes.crear(leerId(req.params.id), parsear(esquemas.lote, req.body)));
  });
  r.post('/:id/lotes/importar-kml', autorizar('lotes:gestionar'), async (req, res) => {
    res.status(201).json(await s.importacionKml.importar(leerId(req.params.id), parsear(esquemas.importarKml, req.body)));
  });
  // El inverso de importar: un archivo para Google Earth (docs/DECISIONES.md §23).
  r.get('/:id/lotes/exportar-kml', autorizar('lotes:ver'), async (req, res) => {
    const { nombreArchivo, contenido } = await s.exportacionKml.exportar(leerId(req.params.id), usuarioDe(req));
    res.attachment(nombreArchivo).type('application/vnd.google-earth.kml+xml').send(contenido);
  });
  return r;
}

export function rutasLotes(s: Servicios): Router {
  const r = Router();
  r.post('/analizar-geometria', autorizar('lotes:gestionar'), async (req, res) => {
    res.json(s.lotes.analizarGeometria(parsear(esquemas.geometria, req.body).geometria));
  });
  r.get('/:id', autorizar('lotes:ver'), async (req, res) => {
    res.json(await s.lotes.obtenerDetalle(leerId(req.params.id), usuarioDe(req)));
  });
  r.put('/:id', autorizar('lotes:gestionar'), async (req, res) => {
    res.json(await s.lotes.actualizar(leerId(req.params.id), parsear(esquemas.lote.partial(), req.body)));
  });
  r.patch('/:id/estado', autorizar('lotes:gestionar'), async (req, res) => {
    res.json(await s.lotes.cambiarEstado(leerId(req.params.id), parsear(esquemas.estadoLote, req.body).estado));
  });
  r.delete('/:id', autorizar('lotes:gestionar'), async (req, res) => {
    await s.lotes.eliminar(leerId(req.params.id));
    res.status(204).end();
  });
  return r;
}

export function rutasClientes(s: Servicios): Router {
  const r = Router();
  r.get('/', autorizar('clientes:ver'), async (req, res) => {
    const { q } = parsear(esquemas.filtrosClientes, req.query);
    const paginacion = leerPaginacion(req.query);
    res.json(paginacion ? await s.clientes.listarPagina(q, paginacion) : await s.clientes.listar(q));
  });
  r.post('/', autorizar('clientes:gestionar'), async (req, res) => {
    res.status(201).json(await s.clientes.crear(parsear(esquemas.cliente, req.body)));
  });
  r.get('/:id', autorizar('clientes:ver'), async (req, res) => {
    res.json(await s.clientes.obtener(leerId(req.params.id), usuarioDe(req)));
  });
  r.put('/:id', autorizar('clientes:gestionar'), async (req, res) => {
    res.json(await s.clientes.actualizar(leerId(req.params.id), parsear(esquemas.clienteEdicion, req.body)));
  });
  return r;
}

export function rutasReservas(s: Servicios): Router {
  const r = Router();
  r.get('/', autorizar('reservas:ver'), async (req, res) => {
    const filtros = parsear(esquemas.filtrosReservas, req.query);
    const paginacion = leerPaginacion(req.query);
    res.json(paginacion ? await s.reservas.listarPagina(filtros, paginacion) : await s.reservas.listar(filtros));
  });
  r.post('/', autorizar('reservas:gestionar'), async (req, res) => {
    res.status(201).json(await s.reservas.crear(parsear(esquemas.reserva, req.body), usuarioDe(req)));
  });
  r.get('/:id', autorizar('reservas:ver'), async (req, res) => {
    res.json(await s.reservas.obtener(leerId(req.params.id)));
  });
  r.post('/:id/cancelar', autorizar('reservas:gestionar'), async (req, res) => {
    const { motivo } = parsear(esquemas.motivoOpcional, req.body);
    res.json(await s.reservas.cancelar(leerId(req.params.id), motivo, usuarioDe(req)));
  });
  return r;
}

export function rutasVentas(s: Servicios): Router {
  const r = Router();
  r.get('/', autorizar('ventas:ver'), async (req, res) => {
    const filtros = parsear(esquemas.filtrosVentas, req.query);
    const paginacion = leerPaginacion(req.query);
    const usuario = usuarioDe(req);
    res.json(paginacion ? await s.ventas.listarPagina(filtros, paginacion, usuario) : await s.ventas.listar(filtros, usuario));
  });
  r.post('/simular-plan', autorizar('ventas:registrar'), async (req, res) => {
    res.json(await s.ventas.simular(parsear(esquemas.simulacionPlan, req.body)));
  });
  r.post('/', autorizar('ventas:registrar'), async (req, res) => {
    res.status(201).json(await s.ventas.registrar(parsear(esquemas.venta, req.body), usuarioDe(req)));
  });
  r.get('/:id', autorizar('ventas:ver'), async (req, res) => {
    res.json(await s.ventas.obtener(leerId(req.params.id), usuarioDe(req)));
  });
  r.post('/:id/anular', autorizar('ventas:anular'), async (req, res) => {
    const { motivo } = parsear(esquemas.motivo, req.body);
    res.json(await s.ventas.anular(leerId(req.params.id), motivo, usuarioDe(req)));
  });
  r.post('/:id/pagos', autorizar('pagos:registrar'), async (req, res) => {
    res.status(201).json(await s.pagos.registrar(leerId(req.params.id), parsear(esquemas.pago, req.body), usuarioDe(req)));
  });
  return r;
}

export function rutasPagos(s: Servicios): Router {
  const r = Router();
  r.post('/:id/anular', autorizar('pagos:anular'), async (req, res) => {
    const { motivo } = parsear(esquemas.motivo, req.body);
    res.json(await s.pagos.anular(leerId(req.params.id), motivo, usuarioDe(req)));
  });
  return r;
}

export function rutasUsuarios(s: Servicios): Router {
  const r = Router();
  r.use(autorizar('usuarios:gestionar'));
  r.get('/', async (req, res) => {
    const paginacion = leerPaginacion(req.query);
    res.json(paginacion ? await s.usuarios.listarPagina(paginacion) : await s.usuarios.listar());
  });
  r.post('/', async (req, res) => {
    res.status(201).json(await s.usuarios.crear(parsear(esquemas.usuario, req.body)));
  });
  r.patch('/:id', async (req, res) => {
    const { activo } = parsear(esquemas.estadoUsuario, req.body);
    res.json(await s.usuarios.cambiarActivo(leerId(req.params.id), activo, usuarioDe(req)));
  });
  return r;
}

export function rutasPortal(s: Servicios): Router {
  const r = Router();
  r.get('/mis-operaciones', autorizar('portal:ver'), async (req, res) => {
    res.json(await s.portal.misOperaciones(usuarioDe(req)));
  });
  return r;
}

export function rutasReportes(s: Servicios): Router {
  const r = Router();
  r.get('/resumen', autorizar('reportes:ver'), async (_req, res) => {
    res.json(await s.reportes.resumenGeneral());
  });
  return r;
}

export function rutasConfiguracion(s: Servicios): Router {
  const r = Router();
  r.get('/', autorizar('configuracion:ver'), async (_req, res) => {
    res.json(await s.configuracion.obtener());
  });
  r.put('/', autorizar('configuracion:gestionar'), async (req, res) => {
    res.json(await s.configuracion.actualizar(parsear(esquemas.configuracion, req.body), usuarioDe(req)));
  });
  return r;
}

/** Siempre responde una página, con los totales de todas las comisiones que cumplen los filtros. */
export function rutasComisiones(s: Servicios): Router {
  const r = Router();
  r.get('/', autorizar('comisiones:ver'), async (req, res) => {
    const filtros = parsear(esquemas.filtrosComisiones, req.query);
    const paginacion = leerPaginacion(req.query) ?? { pagina: 1, porPagina: POR_PAGINA_POR_DEFECTO };
    res.json(await s.comisiones.listarPagina(filtros, paginacion, usuarioDe(req)));
  });
  return r;
}
