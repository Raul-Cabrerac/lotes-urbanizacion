// Consigna §7 y docs/DECISIONES.md §22: solo los usuarios con sesión válida reciben los cambios en vivo.
import { describe, expect, it, vi } from 'vitest';
import { TiempoRealServicio } from '../../../src/aplicacion/servicios/TiempoRealServicio';
import { CIERRE_SIN_AUTENTICAR } from '../../../src/dominio/tiempoReal';
import { ErrorNoAutenticado } from '../../../src/dominio/errores';
import { usuarioAdmin, usuarioAsesor } from '../../apoyo/dobles';

const TOKEN_ASESOR = 'token-del-asesor';
const TOKEN_ADMIN = 'token-del-admin';
const autenticar = (token: string) => JSON.stringify({ tipo: 'autenticar', token });

/** Un navegador conectado, simulado. */
const conexion = () => ({ enviar: vi.fn(), cerrar: vi.fn() });

/** AuthServicio simulado: reconoce los dos tokens de arriba y rechaza cualquier otro. */
const auth = () => ({
  usuarioDesdeToken: vi.fn(async (token: string) => {
    if (token === TOKEN_ASESOR) return usuarioAsesor;
    if (token === TOKEN_ADMIN) return usuarioAdmin;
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
  });
});
