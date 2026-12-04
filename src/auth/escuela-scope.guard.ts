import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { UsuarioAutenticado } from './auth.types';

@Injectable()
export class EscuelaScopeGuard implements CanActivate {
  private readonly logger = new Logger('RBAC');

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      user?: UsuarioAutenticado;
      params?: Record<string, unknown>;
      query?: Record<string, unknown>;
      body?: Record<string, unknown>;
      method?: string;
      originalUrl?: string;
      url?: string;
    }>();
    const usuario = request.user;

    if (!usuario) return true;

    const candidatos = [
      request.params?.escuelaId,
      request.query?.escuelaId,
      request.body?.escuelaId,
    ].filter((valor) => valor !== undefined && valor !== null && valor !== '');

    for (const valor of candidatos) {
      const escuelaSolicitada = Number(valor);

      if (
        Number.isInteger(escuelaSolicitada) &&
        escuelaSolicitada > 0 &&
        escuelaSolicitada !== usuario.escuelaId
      ) {
        this.logger.warn(
          JSON.stringify({
            evento: 'RESOURCE_SCOPE_DENIED',
            usuarioId: usuario.sub,
            rol: usuario.rol,
            escuelaAutenticada: usuario.escuelaId,
            escuelaSolicitada,
            metodo: request.method ?? null,
            ruta: request.originalUrl ?? request.url ?? null,
          }),
        );

        throw new ForbiddenException(
          'No tienes permiso para acceder a recursos de otra escuela.',
        );
      }
    }

    return true;
  }
}
