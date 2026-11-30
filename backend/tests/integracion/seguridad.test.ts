// Consigna §13: Control de acceso HTTP (autenticación y autorización por rol).
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { crearAppDePrueba, iniciarSesionComo, type AppDePrueba } from '../apoyo/app';

describe('Seguridad HTTP · autenticación y autorización por rol', () => {
  let app: AppDePrueba;
  let asesorToken: string;
  let clienteToken: string;

  beforeEach(async () => {
    app = await crearAppDePrueba();
    asesorToken = await iniciarSesionComo(app, 'ASESOR');
    clienteToken = await iniciarSesionComo(app, 'CLIENTE');
  });

  afterEach(async () => {
    await app.cerrar();
  });

  it('responde 401 NO_AUTENTICADO cuando GET /api/proyectos no envía token', async () => {
    // Arrange
    const ruta = '/api/proyectos';
    // Act
    const respuesta = await request(app.express).get(ruta);
    // Assert
    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error.codigo).toBe('NO_AUTENTICADO');
  });

  it('responde 401 TOKEN_INVALIDO cuando GET /api/proyectos recibe un token inválido', async () => {
    // Arrange
    const tokenInvalido = 'token-falso-o-corrupto';
    // Act
    const respuesta = await request(app.express)
      .get('/api/proyectos')
      .set('Authorization', `Bearer ${tokenInvalido}`);
    // Assert
    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error.codigo).toBe('TOKEN_INVALIDO');
  });

  it('responde 403 SIN_PERMISO cuando un ASESOR intenta crear un proyecto en POST /api/proyectos', async () => {
    // Arrange
    const payload = {
      nombre: 'Proyecto No Autorizado',
      descripcion: 'Intento de asesor',
      ubicacion: 'Santa Cruz',
    };
    // Act
    const respuesta = await request(app.express)
      .post('/api/proyectos')
      .set('Authorization', `Bearer ${asesorToken}`)
      .send(payload);
    // Assert
    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error.codigo).toBe('SIN_PERMISO');
  });

  it('responde 403 SIN_PERMISO cuando un ASESOR consulta GET /api/usuarios', async () => {
    // Arrange
    const ruta = '/api/usuarios';
    // Act
    const respuesta = await request(app.express)
      .get(ruta)
      .set('Authorization', `Bearer ${asesorToken}`);
    // Assert
    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error.codigo).toBe('SIN_PERMISO');
  });

  it('responde 403 SIN_PERMISO cuando un CLIENTE consulta GET /api/usuarios', async () => {
    // Arrange
    const ruta = '/api/usuarios';
    // Act
    const respuesta = await request(app.express)
      .get(ruta)
      .set('Authorization', `Bearer ${clienteToken}`);
    // Assert
    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error.codigo).toBe('SIN_PERMISO');
  });

  it('responde 403 SIN_PERMISO cuando un CLIENTE intenta crear un lote en POST /api/proyectos/1/lotes', async () => {
    // Arrange
    const payload = { codigo: 'X-01' };
    // Act
    const respuesta = await request(app.express)
      .post('/api/proyectos/1/lotes')
      .set('Authorization', `Bearer ${clienteToken}`)
      .send(payload);
    // Assert
    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error.codigo).toBe('SIN_PERMISO');
  });
});
