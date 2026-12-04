import type { ConfigService } from '@nestjs/config';

const MIN_SECRET_BYTES = 32;

export const CONFIGURACION_AUTH = Symbol('CONFIGURACION_AUTH');

export const RUTA_COOKIE_REFRESH = '/auth';

export const SAME_SITE_COOKIE = ['lax', 'strict', 'none'] as const;

export type SameSiteCookie = (typeof SAME_SITE_COOKIE)[number];

export type ConfiguracionAuth = {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSegundos: number;
  refreshTtlSegundos: number;
  cookieNombre: string;
  cookieSegura: boolean;
  cookieSameSite: SameSiteCookie;
  cookieDominio?: string;
};

function leerSecreto(config: ConfigService, clave: string): string {
  const valor = config.get<string>(clave);
  if (!valor || Buffer.byteLength(valor) < MIN_SECRET_BYTES) {
    throw new Error(`${clave} debe tener al menos 32 bytes.`);
  }
  return valor;
}

function leerEnteroPositivo(
  config: ConfigService,
  clave: string,
  defecto: number,
): number {
  const valor = config.get<string>(clave);
  if (valor === undefined || valor.trim() === '') return defecto;

  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero <= 0) {
    throw new Error(`${clave} debe ser un entero positivo.`);
  }
  return numero;
}

function leerBooleano(
  config: ConfigService,
  clave: string,
  defecto: boolean,
): boolean {
  const valor = config.get<string>(clave);
  if (valor === undefined || valor.trim() === '') return defecto;

  const normalizado = valor.trim().toLowerCase();
  if (normalizado === 'true') return true;
  if (normalizado === 'false') return false;
  throw new Error(`${clave} debe ser "true" o "false".`);
}

function leerSameSite(config: ConfigService): SameSiteCookie {
  const valor = (config.get<string>('COOKIE_SAME_SITE') ?? 'lax')
    .trim()
    .toLowerCase();
  if (!SAME_SITE_COOKIE.includes(valor as SameSiteCookie)) {
    throw new Error('COOKIE_SAME_SITE debe ser lax, strict o none.');
  }
  return valor as SameSiteCookie;
}

export function cargarConfiguracionAuth(
  config: ConfigService,
): ConfiguracionAuth {
  const accessSecret = leerSecreto(config, 'JWT_SECRET');
  const refreshSecret = leerSecreto(config, 'JWT_REFRESH_SECRET');
  if (accessSecret === refreshSecret) {
    throw new Error('JWT_REFRESH_SECRET debe ser distinto de JWT_SECRET.');
  }

  const cookieSegura = leerBooleano(
    config,
    'COOKIE_SECURE',
    config.get<string>('NODE_ENV') === 'production',
  );
  if (
    config.get<string>('NODE_ENV') === 'production' &&
    !cookieSegura
  ) {
    throw new Error('COOKIE_SECURE debe ser true en producción.');
  }
  const cookieSameSite = leerSameSite(config);
  if (cookieSameSite === 'none' && !cookieSegura) {
    throw new Error('COOKIE_SAME_SITE=none requiere COOKIE_SECURE=true.');
  }

  return {
    accessSecret,
    refreshSecret,
    accessTtlSegundos: leerEnteroPositivo(config, 'ACCESS_TOKEN_TTL', 900),
    refreshTtlSegundos: leerEnteroPositivo(config, 'REFRESH_TOKEN_TTL', 604800),
    cookieNombre:
      (config.get<string>('REFRESH_COOKIE_NAME') ?? '').trim() || 'kgm_refresh',
    cookieSegura,
    cookieSameSite,
    cookieDominio: config.get<string>('COOKIE_DOMAIN')?.trim() || undefined,
  };
}
