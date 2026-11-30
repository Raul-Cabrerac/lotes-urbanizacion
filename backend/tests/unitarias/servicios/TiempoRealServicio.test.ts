// Consigna §7 y docs/DECISIONES.md §22: solo los usuarios con sesión válida reciben los cambios en vivo.
import { describe, expect, it, vi } from 'vitest';
import { TiempoRealServicio } from '../../../src/aplicacion/servicios/TiempoRealServicio';
import { CIERRE_SIN_AUTENTICAR } from '../../../src/dominio/tiempoReal';
import { ErrorNoAutenticado } from '../../../src/dominio/errores';
import { permisosDeRol } from '../../../src/dominio/permisos';
import type { UsuarioActual } from '../../../src/aplicacion/puertos';
import { usuarioAdmin, usuarioAsesor } from '../../apoyo/dobles';

const TOKEN_ASESOR = 'token-del-asesor';
const TOKEN_ADMIN = 'token-del-admin';
const TOKEN_CLIENTE = 'token-del-cliente';
const usuarioCliente: UsuarioActual = {
  id: 3,
  nombre: 'María René',
  email: 'cliente@lotes.bo',
  rol: 'CLIENTE',
  clienteId: 1,
  permisos: permisosDeRol('CLIENTE'),
};
const autenticar = (token: string) => JSON.stringify({ tipo: 'autenticar', token });

/** Un navegador conectado, simulado. */
const conexion = () => ({ enviar: vi.fn(), cerrar: vi.fn() });

/** AuthServicio simulado: reconoce los tokens de arriba y rechaza cualquier otro. */
const auth = () => ({
  usuarioDesdeToken: vi.fn(async (token: string) => {
    if (token === TOKEN_ASESOR) return usuarioAsesor;
    if (token === TOKEN_ADMIN) return usuarioAdmin;
    if (token === TOKEN_CLIENTE) return usuarioCliente;
    throw new ErrorNoAutenticado('Su sesión ya no es válida.');
  }),
});

describe('TiempoRealServicio', () => {
  describe('recibir', () => {
    it('autentica la conexión y responde «listo» cuando el primer mensaje trae un token válido', async () => {
      // Arrange
      const servicio = new TiempoRealServicio(auth());
      const navegador = conexion();
      servicio.conectar(navegador);
      // Act
      await servicio.recibir(navegador, autenticar(TOKEN_ASESOR));
      // Assert
      expect(servicio.estaAutenticada(navegador)).toBe(true);
      expect(navegador.enviar).toHaveBeenCalledWith(JSON.stringify({ tipo: 'listo' }));
      expect(servicio.conectados).toBe(1);
    });

    it('cierra la conexión con 4401 y la olvida cuando el token no es válido', async () => {
      // Arrange
      const servicio = new TiempoRealServicio(auth());
      const navegador = conexion();
      servicio.conectar(navegador);
      // Act
      await servicio.recibir(navegador, autenticar('token-vencido'));
      // Assert
      expect(navegador.cerrar).toHaveBeenCalledWith(CIERRE_SIN_AUTENTICAR, expect.any(String));
      expect(servicio.estaAutenticada(navegador)).toBe(false);
      expect(servicio.conectados).toBe(0);
    });

    it('cierra la conexión sin consultar la sesión cuando el mensaje no es de autenticación', async () => {
      // Arrange
      const autenticacion = auth();
      const servicio = new TiempoRealServicio(autenticacion);
      const navegador = conexion();
      servicio.conectar(navegador);
      // Act
      await servicio.recibir(navegador, 'hola');
      // Assert
      expect(navegador.cerrar).toHaveBeenCalledWith(CIERRE_SIN_AUTENTICAR, expect.any(String));
      expect(autenticacion.usuarioDesdeToken).not.toHaveBeenCalled();
    });

    it('ignora los mensajes de una conexión que ya se autenticó', async () => {
      // Arrange
      const autenticacion = auth();
      const servicio = new TiempoRealServicio(autenticacion);
      const navegador = conexion();
      servicio.conectar(navegador);
      await servicio.recibir(navegador, autenticar(TOKEN_ASESOR));
      // Act
      await servicio.recibir(navegador, autenticar('otro-token'));
      // Assert
      expect(autenticacion.usuarioDesdeToken).toHaveBeenCalledTimes(1);
      expect(navegador.cerrar).not.toHaveBeenCalled();
    });

    it('ignora los mensajes de una conexión que ya se desconectó', async () => {
      // Arrange
      const autenticacion = auth();
      const servicio = new TiempoRealServicio(autenticacion);
      const navegador = conexion();
      servicio.conectar(navegador);
      servicio.desconectar(navegador);
      // Act
      await servicio.recibir(navegador, autenticar(TOKEN_ASESOR));
      // Assert
      expect(autenticacion.usuarioDesdeToken).not.toHaveBeenCalled();
      expect(servicio.conectados).toBe(0);
    });

    it('propaga un error que no es de autenticación (por ejemplo, la base no responde) sin cerrar la conexión', async () => {
      // Arrange
      const servicio = new TiempoRealServicio({ usuarioDesdeToken: vi.fn().mockRejectedValue(new Error('sin base')) });
      const navegador = conexion();
      servicio.conectar(navegador);
      // Act + Assert
      await expect(servicio.recibir(navegador, autenticar(TOKEN_ASESOR))).rejects.toThrow('sin base');
      expect(navegador.cerrar).not.toHaveBeenCalled();
    });

    it('ignora un segundo mensaje de autenticación concurrente mientras el primero aún se valida', async () => {
      // Arrange
      let resolver!: (usuario: UsuarioActual) => void;
      const autenticacion = {
        usuarioDesdeToken: vi.fn(() => new Promise<UsuarioActual>((r) => { resolver = r; })),
      };
      const servicio = new TiempoRealServicio(autenticacion);
      const navegador = conexion();
      servicio.conectar(navegador);
      // Act
      const primero = servicio.recibir(navegador, autenticar(TOKEN_ASESOR));
      const segundo = servicio.recibir(navegador, autenticar(TOKEN_ASESOR));
      resolver(usuarioAsesor);
      await Promise.all([primero, segundo]);
      // Assert
      expect(autenticacion.usuarioDesdeToken).toHaveBeenCalledTimes(1);
      expect(navegador.enviar).toHaveBeenCalledTimes(1);
      expect(servicio.conectados).toBe(1);
    });

    it('no reinserta ni responde «listo» si la conexión se cierra mientras se valida el token', async () => {
      // Arrange
      let resolver!: (usuario: UsuarioActual) => void;
      const servicio = new TiempoRealServicio({
        usuarioDesdeToken: vi.fn(() => new Promise<UsuarioActual>((r) => { resolver = r; })),
      });
      const navegador = conexion();
      servicio.conectar(navegador);
      // Act
      const pendiente = servicio.recibir(navegador, autenticar(TOKEN_ASESOR));
      servicio.desconectar(navegador);
      resolver(usuarioAsesor);
      await pendiente;
      // Assert
      expect(servicio.estaAutenticada(navegador)).toBe(false);
      expect(servicio.conectados).toBe(0);
      expect(navegador.enviar).not.toHaveBeenCalled();
    });
  });

  describe('avisar', () => {
    it('envía el recurso que cambió a todos los usuarios autenticados', async () => {
      // Arrange
      const servicio = new TiempoRealServicio(auth());
      const asesor = conexion();
      const admin = conexion();
      servicio.conectar(asesor);
      servicio.conectar(admin);
      await servicio.recibir(asesor, autenticar(TOKEN_ASESOR));
      await servicio.recibir(admin, autenticar(TOKEN_ADMIN));
      // Act
      const avisados = servicio.avisar('reservas');
      // Assert
      const aviso = JSON.stringify({ tipo: 'cambio', recurso: 'reservas' });
      expect(avisados).toBe(2);
      expect(asesor.enviar).toHaveBeenLastCalledWith(aviso);
      expect(admin.enviar).toHaveBeenLastCalledWith(aviso);
    });

    it('no envía nada a una conexión que todavía no mandó su token', () => {
      // Arrange
      const servicio = new TiempoRealServicio(auth());
      const anonimo = conexion();
      servicio.conectar(anonimo);
      // Act
      const avisados = servicio.avisar('ventas');
      // Assert
      expect(avisados).toBe(0);
      expect(anonimo.enviar).not.toHaveBeenCalled();
    });

    it('deja de avisar a un usuario cuando se desconecta', async () => {
      // Arrange
      const servicio = new TiempoRealServicio(auth());
      const asesor = conexion();
      servicio.conectar(asesor);
      await servicio.recibir(asesor, autenticar(TOKEN_ASESOR));
      servicio.desconectar(asesor);
      // Act
      const avisados = servicio.avisar('lotes');
      // Assert
      expect(avisados).toBe(0);
      expect(asesor.enviar).toHaveBeenCalledTimes(1); // solo el «listo» de la autenticación
    });

    it('filtra avisos por rol: no envía usuarios a asesor ni lotes/proyectos/configuracion a cliente', async () => {
      // Arrange
      const servicio = new TiempoRealServicio(auth());
      const admin = conexion();
      const asesor = conexion();
      const cliente = conexion();
      servicio.conectar(admin);
      servicio.conectar(asesor);
      servicio.conectar(cliente);
      await servicio.recibir(admin, autenticar(TOKEN_ADMIN));
      await servicio.recibir(asesor, autenticar(TOKEN_ASESOR));
      await servicio.recibir(cliente, autenticar(TOKEN_CLIENTE));
      // Act
      const avisadosUsuarios = servicio.avisar('usuarios');
      const avisadosLotes = servicio.avisar('lotes');
      const avisadosPagos = servicio.avisar('pagos');
      // Assert
      expect(avisadosUsuarios).toBe(1);
      expect(avisadosLotes).toBe(2);
      expect(avisadosPagos).toBe(3);
      expect(cliente.enviar).toHaveBeenCalledTimes(2); // listo + pagos
    });
  });
});
