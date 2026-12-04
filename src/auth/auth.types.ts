export const ROLES_USUARIO = ['ADMINISTRADOR', 'DOCENTE', 'TUTOR'] as const;

export type RolUsuario = (typeof ROLES_USUARIO)[number];

export type UsuarioAutenticado = {
  sub: number;
  escuelaId: number;
  rol: RolUsuario;
};

export const TIPO_TOKEN_REFRESH = 'refresh' as const;

export type PayloadAccessToken = UsuarioAutenticado & {
  tokenVersion: number;
  exp?: number;
  iat?: number;
};

export type PayloadRefreshToken = {
  sub: number;
  tokenVersion: number;
  typ: typeof TIPO_TOKEN_REFRESH;
  exp?: number;
  iat?: number;
};

export function esRolUsuario(valor: unknown): valor is RolUsuario {
  return valor === 'ADMINISTRADOR' || valor === 'DOCENTE' || valor === 'TUTOR';
}

export function esTokenVersion(valor: unknown): valor is number {
  return Number.isInteger(valor) && (valor as number) >= 0;
}

export function esPayloadRefreshToken(
  valor: unknown,
): valor is PayloadRefreshToken {
  if (!valor || typeof valor !== 'object') return false;

  const payload = valor as Record<string, unknown>;
  return (
    Number.isInteger(payload.sub) &&
    esTokenVersion(payload.tokenVersion) &&
    payload.typ === TIPO_TOKEN_REFRESH
  );
}
