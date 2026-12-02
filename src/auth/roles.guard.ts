import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_REQUERIDOS } from './roles.decorator';
import type { RolUsuario, UsuarioAutenticado } from './auth.types';

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger('RBAC');

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<RolUsuario[]>(
      ROLES_REQUERIDOS,
      [context.getHandler(), context.getClass()],
    );
    if (!roles?.length) return true;

    const request = context
      .switchToHttp()
      .getRequest<{
        user?: UsuarioAutenticado;
        method?: string;
        originalUrl?: string;
        url?: string;
      }>();
    if (!request.user || !roles.includes(request.user.rol)) {
      this.logger.warn(
        JSON.stringify({
          evento: 'RBAC_ACCESS_DENIED',
          usuarioId: request.user?.sub ?? null,
          rol: request.user?.rol ?? null,
          metodo: request.method ?? null,
          ruta: request.originalUrl ?? request.url ?? null,
          rolesPermitidos: roles,
        }),
      );
      throw new ForbiddenException('Acceso denegado para este rol.');
    }
    return true;
  }
}
