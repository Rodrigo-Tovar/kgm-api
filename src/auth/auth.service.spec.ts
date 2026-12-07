import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { TIPO_TOKEN_REFRESH, type PayloadRefreshToken } from './auth.types';
import type { ConfiguracionAuth } from './auth.config';
import type { PasswordService } from './password.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;
  let jwt: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let passwords: { verificar: jest.Mock; hash: jest.Mock };

  const configuracion: ConfiguracionAuth = {
    accessSecret: 'a'.repeat(32),
    refreshSecret: 'b'.repeat(32),
    accessTtlSegundos: 900,
    refreshTtlSegundos: 604800,
    cookieNombre: 'kgm_refresh',
    cookieSegura: false,
    cookieSameSite: 'lax',
  };

  const usuarioBase = {
    id: 7,
    escuelaId: 3,
    email: 'persona@kgm.test',
    password: 'scrypt$hash$guardado',
    rol: 'ADMINISTRADOR',
    tokenVersion: 0,
    activo: true,
    createdAt: null,
    administrador: null,
    docente: null,
    tutor: null,
  };

  const payloadRefresh: PayloadRefreshToken = {
    sub: 7,
    tokenVersion: 0,
    typ: TIPO_TOKEN_REFRESH,
  };

  beforeEach(() => {
    prisma = {
      usuario: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };
    jwt = {
      signAsync: jest
        .fn()
        .mockImplementation((payload: { typ?: string }) =>
          Promise.resolve(
            payload?.typ === TIPO_TOKEN_REFRESH
              ? 'refresh-firmado'
              : 'access-firmado',
          ),
        ),
      verifyAsync: jest.fn(),
    };
    passwords = {
      verificar: jest.fn().mockResolvedValue(true),
      hash: jest.fn(),
    };

    service = new AuthService(
      prisma as PrismaService,
      jwt as unknown as JwtService,
      {} as ConfigService,
      passwords as unknown as PasswordService,
      configuracion,
    );
  });

  it('rejects a refresh for an inactive user', async () => {
    jwt.verifyAsync.mockResolvedValue(payloadRefresh);
    prisma.usuario.findUnique.mockResolvedValue({
      ...usuarioBase,
      activo: false,
    });

    await expect(
      service.refrescarSesion('refresh-firmado'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('rejects an inactive account after validating the password', async () => {
    prisma.usuario.findFirst.mockResolvedValue({ ...usuarioBase, activo: false });

    await expect(
      service.iniciarSesion({
        email: usuarioBase.email,
        password: 'SchoolAccess-2026!',
      }),
    ).rejects.toMatchObject({
      constructor: ForbiddenException,
      message: 'La cuenta se encuentra suspendida',
    });
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('returns access and refresh tokens with the administrator data on valid credentials', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      ...usuarioBase,
      email: 'admin@kgm.test',
      administrador: {
        nombre: 'Ana Administradora',
        fotoUrl: '/uploads/administradores/ana.png',
      },
    });

    const resultado = await service.iniciarSesion({
      email: '  Admin@KGM.Test ',
      password: 'SchoolAccess-2026!',
    });

    expect(prisma.usuario.findFirst).toHaveBeenCalledWith({
      where: { email: { equals: 'admin@kgm.test', mode: 'insensitive' } },
      include: { administrador: true, docente: true, tutor: true },
    });
    expect(jwt.signAsync).toHaveBeenNthCalledWith(1, {
      sub: 7,
      escuelaId: 3,
      rol: 'ADMINISTRADOR',
      tokenVersion: 0,
    });
    expect(jwt.signAsync).toHaveBeenNthCalledWith(
      2,
      { sub: 7, tokenVersion: 0, typ: TIPO_TOKEN_REFRESH },
      {
        secret: configuracion.refreshSecret,
        expiresIn: configuracion.refreshTtlSegundos,
      },
    );
    expect(resultado).toEqual({
      accessToken: 'access-firmado',
      refreshToken: 'refresh-firmado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: {
        id: 7,
        escuelaId: 3,
        email: 'admin@kgm.test',
        rol: 'ADMINISTRADOR',
        nombre: 'Ana Administradora',
        foto: '/uploads/administradores/ana.png',
      },
    });
  });

  it('builds the display name from the teacher profile', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      ...usuarioBase,
      rol: 'DOCENTE',
      docente: {
        nombre: 'Luis',
        apellidoPaterno: 'Gómez',
        apellidoMaterno: 'Ruiz',
      },
    });

    const resultado = await service.iniciarSesion({
      email: usuarioBase.email,
      password: 'SchoolAccess-2026!',
    });

    expect(resultado.usuario.nombre).toBe('Luis Gómez Ruiz');
  });

  it('builds the display name from the tutor profile without falling back to an empty string', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      ...usuarioBase,
      rol: 'TUTOR',
      tutor: {
        nombre: 'Marta',
        apellidoPaterno: 'Soto',
        apellidoMaterno: null,
      },
    });

    const resultado = await service.iniciarSesion({
      email: usuarioBase.email,
      password: 'SchoolAccess-2026!',
    });

    expect(resultado.usuario.nombre).toBe('Marta Soto');
    expect(resultado.usuario.nombre).not.toBe('');
  });

  it('falls back to the email when no profile name is available', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      ...usuarioBase,
      email: 'sinperfil@kgm.test',
    });

    const resultado = await service.iniciarSesion({
      email: 'sinperfil@kgm.test',
      password: 'SchoolAccess-2026!',
    });

    expect(resultado.usuario.nombre).toBe('sinperfil@kgm.test');
  });

  it('verifies against the dummy hash and rejects unknown emails', async () => {
    prisma.usuario.findFirst.mockResolvedValue(null);

    await expect(
      service.iniciarSesion({
        email: 'nadie@kgm.test',
        password: 'SchoolAccess-2026!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(passwords.verificar).toHaveBeenCalledTimes(1);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('rejects a wrong password without signing a token', async () => {
    prisma.usuario.findFirst.mockResolvedValue(usuarioBase);
    passwords.verificar.mockResolvedValue(false);

    await expect(
      service.iniciarSesion({
        email: usuarioBase.email,
        password: 'WrongAccess-2026!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('rejects a login when the stored role is not supported', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      ...usuarioBase,
      rol: 'DESCONOCIDO',
    });

    await expect(
      service.iniciarSesion({
        email: usuarioBase.email,
        password: 'SchoolAccess-2026!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('refreshes an access token without rotating the refresh token', async () => {
    jwt.verifyAsync.mockResolvedValue(payloadRefresh);
    prisma.usuario.findUnique.mockResolvedValue({
      ...usuarioBase,
      administrador: { nombre: 'Ana Administradora' },
    });

    const resultado = await service.refrescarSesion('refresh-firmado');

    expect(jwt.verifyAsync).toHaveBeenCalledWith('refresh-firmado', {
      secret: configuracion.refreshSecret,
      algorithms: ['HS256'],
    });
    expect(prisma.usuario.findUnique).toHaveBeenCalledWith({
      where: { id: 7 },
      include: { administrador: true, docente: true, tutor: true },
    });
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: 7,
      escuelaId: 3,
      rol: 'ADMINISTRADOR',
      tokenVersion: 0,
    });
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(resultado).toEqual({
      accessToken: 'access-firmado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario: {
        id: 7,
        escuelaId: 3,
        email: 'persona@kgm.test',
        rol: 'ADMINISTRADOR',
        nombre: 'Ana Administradora',
        foto: null,
      },
    });
  });

  it('rejects a refresh without a cookie', async () => {
    await expect(service.refrescarSesion(undefined)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(jwt.verifyAsync).not.toHaveBeenCalled();
    expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a refresh with an invalid signature', async () => {
    jwt.verifyAsync.mockRejectedValue(new Error('invalid signature'));

    await expect(
      service.refrescarSesion('refresh-invalido'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a token that is not a refresh token', async () => {
    jwt.verifyAsync.mockResolvedValue({
      sub: 7,
      tokenVersion: 0,
      typ: 'access',
    });

    await expect(
      service.refrescarSesion('access-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a refresh when the user no longer exists', async () => {
    jwt.verifyAsync.mockResolvedValue(payloadRefresh);
    prisma.usuario.findUnique.mockResolvedValue(null);

    await expect(
      service.refrescarSesion('refresh-firmado'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('rejects a refresh when tokenVersion no longer matches', async () => {
    jwt.verifyAsync.mockResolvedValue(payloadRefresh);
    prisma.usuario.findUnique.mockResolvedValue({
      ...usuarioBase,
      tokenVersion: 1,
    });

    await expect(
      service.refrescarSesion('refresh-firmado'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('revokes all sessions by incrementing tokenVersion on logout', async () => {
    jwt.verifyAsync.mockResolvedValue(payloadRefresh);
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 0 });
    prisma.usuario.update.mockResolvedValue({ tokenVersion: 1 });

    await service.cerrarSesion('refresh-firmado');

    expect(prisma.usuario.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { tokenVersion: { increment: 1 } },
    });
  });

  it('does not revoke sessions when the refresh token is missing or invalid', async () => {
    await service.cerrarSesion(undefined);
    jwt.verifyAsync.mockRejectedValue(new Error('invalid signature'));
    await service.cerrarSesion('refresh-invalido');

    expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('does not revoke sessions when the refresh token was already revoked', async () => {
    jwt.verifyAsync.mockResolvedValue(payloadRefresh);
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 1 });

    await service.cerrarSesion('refresh-firmado');

    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });
});
