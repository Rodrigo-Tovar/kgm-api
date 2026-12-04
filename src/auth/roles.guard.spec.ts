import {
  ForbiddenException,
  Logger,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { ROLES_REQUERIDOS } from './roles.decorator';

describe('RolesGuard - HU-4.4', () => {
  let guard: RolesGuard;
  let reflector: Reflector;
  let obtenerRoles: jest.Mock;

  function contexto(rol?: string): ExecutionContext {
    return {
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({
        getRequest: () => ({
          user: rol
            ? { sub: 5, escuelaId: 3, rol }
            : undefined,
          method: 'GET',
          originalUrl: '/alumnos',
        }),
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    obtenerRoles = jest.fn();
    reflector = {
      getAllAndOverride: obtenerRoles,
    } as unknown as Reflector;

    guard = new RolesGuard(reflector);
    jest.spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('permite el acceso al administrador autorizado', () => {
    obtenerRoles.mockReturnValue(['ADMINISTRADOR']);

    expect(
      guard.canActivate(contexto('ADMINISTRADOR')),
    ).toBe(true);

    expect(obtenerRoles).toHaveBeenCalledWith(
      ROLES_REQUERIDOS,
      expect.any(Array),
    );
  });

  it('permite al docente acceder a funciones academicas', () => {
    obtenerRoles.mockReturnValue([
      'ADMINISTRADOR',
      'DOCENTE',
    ]);

    expect(
      guard.canActivate(contexto('DOCENTE')),
    ).toBe(true);
  });

  it('permite al tutor acceder a sus funciones autorizadas', () => {
    obtenerRoles.mockReturnValue(['TUTOR']);

    expect(
      guard.canActivate(contexto('TUTOR')),
    ).toBe(true);
  });

  it.each(['DOCENTE', 'TUTOR'])(
    'deniega funciones administrativas al rol %s',
    (rol) => {
      obtenerRoles.mockReturnValue(['ADMINISTRADOR']);

      expect(() =>
        guard.canActivate(contexto(rol)),
      ).toThrow(ForbiddenException);
    },
  );

  it('deniega el acceso cuando falta el usuario', () => {
    obtenerRoles.mockReturnValue(['ADMINISTRADOR']);

    expect(() =>
      guard.canActivate(contexto()),
    ).toThrow(ForbiddenException);
  });

  it('registra el intento de acceso no autorizado', () => {
    obtenerRoles.mockReturnValue(['ADMINISTRADOR']);

    expect(() =>
      guard.canActivate(contexto('DOCENTE')),
    ).toThrow(ForbiddenException);

    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      JSON.stringify({
        evento: 'RBAC_ACCESS_DENIED',
        usuarioId: 5,
        rol: 'DOCENTE',
        metodo: 'GET',
        ruta: '/alumnos',
        rolesPermitidos: ['ADMINISTRADOR'],
      }),
    );
  });

  it('no registra una denegacion si el rol esta autorizado', () => {
    obtenerRoles.mockReturnValue(['ADMINISTRADOR']);

    expect(
      guard.canActivate(contexto('ADMINISTRADOR')),
    ).toBe(true);

    expect(Logger.prototype.warn).not.toHaveBeenCalled();
  });
});