import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { BootstrapAdminDto } from './dto/bootstrap-admin.dto';
import type { LoginDto } from './dto/login.dto';
import { CONFIGURACION_AUTH, type ConfiguracionAuth } from './auth.config';
import {
  TIPO_TOKEN_REFRESH,
  esPayloadRefreshToken,
  esRolUsuario,
  type PayloadRefreshToken,
  type RolUsuario,
} from './auth.types';
import { PasswordService } from './password.service';
import { timingSafeEqual } from 'node:crypto';

const MENSAJE_SESION_INVALIDA = 'La sesión no es válida o expiró.';
const DUMMY_PASSWORD_HASH =
  'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AyFkEa74U2k5-hZWArU4HwxSSWeHwGmG7_kjDaxKOGkS5MC4mF8ZuSaNpjRcFER_rsaaQZWxY2ZZTFRWahBI0Q';

type PerfilNombre = {
  nombre: string;
  apellidoPaterno: string;
  apellidoMaterno: string | null;
  fotoUrl?: string | null;
};

type UsuarioConPerfiles = {
  id: number;
  escuelaId: number;
  email: string;
  rol: string;
  tokenVersion: number;
  activo: boolean;
  administrador: { nombre: string; fotoUrl: string | null } | null;
  docente: PerfilNombre | null;
  tutor: PerfilNombre | null;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly passwords: PasswordService,
    @Inject(CONFIGURACION_AUTH)
    private readonly auth: ConfiguracionAuth,
  ) {}

  async iniciarSesion(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const usuario = await this.prisma.usuario.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      include: {
        administrador: true,
        docente: true,
        tutor: true,
      },
    });

    const passwordValido = await this.passwords.verificar(
      dto.password,
      usuario?.password ?? DUMMY_PASSWORD_HASH,
    );
    if (!usuario || !passwordValido) {
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }

    if (usuario.activo === false) {
      throw new ForbiddenException('La cuenta se encuentra suspendida');
    }

    const rol = this.obtenerRolValido(usuario.rol);
    const accessToken = await this.firmarAccessToken(usuario, rol);
    const refreshToken = await this.firmarRefreshToken(usuario);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.auth.accessTtlSegundos,
      usuario: this.datosSesion(usuario, rol),
    };
  }

  async refrescarSesion(refreshToken?: string) {
    const payload = await this.verificarRefreshToken(refreshToken);
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      include: {
        administrador: true,
        docente: true,
        tutor: true,
      },
    });

    if (
      !usuario ||
      usuario.activo === false ||
      usuario.tokenVersion !== payload.tokenVersion
    ) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }

    const rol = this.obtenerRolValido(usuario.rol);
    const accessToken = await this.firmarAccessToken(usuario, rol);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.auth.accessTtlSegundos,
      usuario: this.datosSesion(usuario, rol),
    };
  }

  async cerrarSesion(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;

    let payload: PayloadRefreshToken;
    try {
      payload = await this.verificarRefreshToken(refreshToken);
    } catch {
      return;
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      select: { tokenVersion: true },
    });
    if (!usuario || usuario.tokenVersion !== payload.tokenVersion) return;

    try {
      await this.prisma.usuario.update({
        where: { id: payload.sub },
        data: { tokenVersion: { increment: 1 } },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        return;
      }
      throw error;
    }
  }

  private async verificarRefreshToken(
    refreshToken?: string,
  ): Promise<PayloadRefreshToken> {
    if (!refreshToken) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }

    let payload: unknown;
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.auth.refreshSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }

    if (!esPayloadRefreshToken(payload)) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return payload;
  }

  private firmarAccessToken(
    usuario: UsuarioConPerfiles,
    rol: RolUsuario,
  ): Promise<string> {
    return this.jwtService.signAsync({
      sub: usuario.id,
      escuelaId: usuario.escuelaId,
      rol,
      tokenVersion: usuario.tokenVersion,
    });
  }

  private firmarRefreshToken(usuario: UsuarioConPerfiles): Promise<string> {
    return this.jwtService.signAsync(
      {
        sub: usuario.id,
        tokenVersion: usuario.tokenVersion,
        typ: TIPO_TOKEN_REFRESH,
      },
      {
        secret: this.auth.refreshSecret,
        expiresIn: this.auth.refreshTtlSegundos,
      },
    );
  }

  private obtenerRolValido(rol: string): RolUsuario {
    if (!esRolUsuario(rol)) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    return rol;
  }

  private datosSesion(usuario: UsuarioConPerfiles, rol: RolUsuario) {
    return {
      id: usuario.id,
      escuelaId: usuario.escuelaId,
      email: usuario.email,
      rol,
      nombre: this.calcularNombre(usuario),
      foto:
        usuario.administrador?.fotoUrl ??
        usuario.docente?.fotoUrl ??
        null,
    };
  }

  private calcularNombre(
    usuario: Pick<
      UsuarioConPerfiles,
      'email' | 'administrador' | 'docente' | 'tutor'
    >,
  ): string {
    return (
      usuario.administrador?.nombre?.trim() ||
      [
        usuario.docente?.nombre,
        usuario.docente?.apellidoPaterno,
        usuario.docente?.apellidoMaterno,
      ]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      [
        usuario.tutor?.nombre,
        usuario.tutor?.apellidoPaterno,
        usuario.tutor?.apellidoMaterno,
      ]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      usuario.email
    );
  }

  async crearAdministradorInicial(dto: BootstrapAdminDto, secret?: string) {
    const configuredSecret = this.config.get<string>('ADMIN_BOOTSTRAP_SECRET');
    if (!configuredSecret || Buffer.byteLength(configuredSecret) < 32) {
      throw new ServiceUnavailableException(
        'El bootstrap administrativo no está configurado en el servidor.',
      );
    }

    const supplied = Buffer.from(secret ?? '');
    const expected = Buffer.from(configuredSecret);
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      throw new UnauthorizedException('El secreto de bootstrap no es válido.');
    }

    const email = dto.email.trim().toLowerCase();
    const nombre = dto.nombre.trim();
    if (!nombre) {
      throw new ConflictException(
        'El nombre del administrador es obligatorio.',
      );
    }
    const password = await this.passwords.hash(dto.password);

    try {
      const usuario = await this.prisma.$transaction(
        async (tx) => {
          const escuela = await tx.escuela.findUnique({
            where: { id: dto.escuelaId },
            select: { id: true },
          });
          if (!escuela) {
            throw new ConflictException('La escuela indicada no existe.');
          }

          const administradorExistente = await tx.usuario.findFirst({
            where: {
              escuelaId: dto.escuelaId,
              rol: 'ADMINISTRADOR',
            },
            select: { id: true },
          });
          if (administradorExistente) {
            throw new ConflictException(
              'La escuela ya cuenta con un administrador. Usa el inicio de sesión.',
            );
          }

          return tx.usuario.create({
            data: {
              escuelaId: dto.escuelaId,
              email,
              password,
              rol: 'ADMINISTRADOR',
              administrador: {
                create: {
                  escuelaId: dto.escuelaId,
                  nombre,
                  telefono: dto.telefono?.trim() || null,
                },
              },
            },
            select: { id: true, escuelaId: true, email: true, rol: true },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      return {
        id: usuario.id,
        escuelaId: usuario.escuelaId,
        email: usuario.email,
        rol: usuario.rol,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      ) {
        throw new ConflictException(
          'El correo ya está registrado o el administrador inicial ya fue creado.',
        );
      }
      throw error;
    }
  }
}
