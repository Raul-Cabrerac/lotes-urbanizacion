import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { recursoCambiado, type RecursoEnVivo } from '../../dominio/tiempoReal';

/**
 * Cuando una petición termina bien y cambió datos, avisa qué recurso cambió a los usuarios
 * conectados (docs/DECISIONES.md §22). Se avisa al terminar la respuesta: para entonces la
 * transacción ya se confirmó y los demás leen los datos nuevos.
 */
export function avisarCambios(tiempoReal: { avisar(recurso: RecursoEnVivo): number }): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    res.on('finish', () => {
      const recurso = recursoCambiado(req.method, req.originalUrl, res.statusCode);
      if (recurso) tiempoReal.avisar(recurso);
    });
    next();
  };
}
