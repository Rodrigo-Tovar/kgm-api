import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { EscuelaScopeGuard } from './escuela-scope.guard';

describe('EscuelaScopeGuard', () => {
  const guard = new EscuelaScopeGuard();

  function contexto(request: Record<string, unknown>): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  it('permite la escuela autenticada en params, query o body', () => {
    const base = {
      user: { sub: 1, escuelaId: 3, rol: 'ADMINISTRADOR' },
      method: 'GET',
      originalUrl: '/prueba',
    };

    expect(
      guard.canActivate(contexto({ ...base, params: { escuelaId: '3' } })),
    ).toBe(true);
    expect(
      guard.canActivate(contexto({ ...base, query: { escuelaId: '3' } })),
    ).toBe(true);
    expect(
      guard.canActivate(contexto({ ...base, body: { escuelaId: 3 } })),
    ).toBe(true);
  });

  it('bloquea el acceso a una escuela distinta', () => {
    const request = {
      user: { sub: 1, escuelaId: 3, rol: 'ADMINISTRADOR' },
      params: {},
      query: { escuelaId: '8' },
      body: {},
      method: 'GET',
      originalUrl: '/alumnos?escuelaId=8',
    };

    expect(() => guard.canActivate(contexto(request))).toThrow(
      ForbiddenException,
    );
  });
});
