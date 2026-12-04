import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import {
  esRolUsuario,
  esTokenVersion,
  type PayloadAccessToken,
  type UsuarioAutenticado,
} from './auth.types';

type SolicitudAutenticada = Request & {
  user?: UsuarioAutenticado;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SolicitudAutenticada>();
    const authorization = request.headers.authorization;
    const [scheme, token] = authorization?.split(' ') ?? [];

    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Debes iniciar sesión para continuar.');
    }

    let payload: PayloadAccessToken;
    try {
      payload = await this.jwtService.verifyAsync<PayloadAccessToken>(token, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('La sesión no es válida o expiró.');
    }

    if (
      !Number.isInteger(payload.sub) ||
      !Number.isInteger(payload.escuelaId) ||
      !esRolUsuario(payload.rol) ||
      !esTokenVersion(payload.tokenVersion)
    ) {
      throw new UnauthorizedException('La sesión no es válida.');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      select: { tokenVersion: true, activo: true },
    });
    if (!usuario || !usuario.activo || usuario.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedException('La sesión fue revocada.');
    }

    request.user = {
      sub: payload.sub,
      escuelaId: payload.escuelaId,
      rol: payload.rol,
    };
    return true;
  }
}
