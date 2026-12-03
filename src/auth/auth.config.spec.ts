import type { ConfigService } from '@nestjs/config';
import { cargarConfiguracionAuth } from './auth.config';

function config(values: Record<string, string>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as ConfigService;
}

describe('cargarConfiguracionAuth', () => {
  const secretos = {
    JWT_SECRET: 'access-secret-long-enough-for-unit-test',
    JWT_REFRESH_SECRET: 'refresh-secret-long-enough-for-unit-test',
  };

  it('activa cookies seguras por defecto en producción', () => {
    const resultado = cargarConfiguracionAuth(
      config({ ...secretos, NODE_ENV: 'production' }),
    );

    expect(resultado.cookieSegura).toBe(true);
    expect(resultado.cookieSameSite).toBe('lax');
  });

  it('rechaza cookies no seguras en producción', () => {
    expect(() =>
      cargarConfiguracionAuth(
        config({
          ...secretos,
          NODE_ENV: 'production',
          COOKIE_SECURE: 'false',
        }),
      ),
    ).toThrow('COOKIE_SECURE debe ser true en producción.');
  });
});
