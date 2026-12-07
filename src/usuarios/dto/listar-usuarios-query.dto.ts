import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ROLES_USUARIO, type RolUsuario } from '../../auth/auth.types';

export const ESTADOS_FILTRO_USUARIO = ['ACTIVO', 'INACTIVO'] as const;
export type EstadoFiltroUsuario = (typeof ESTADOS_FILTRO_USUARIO)[number];

export class ListarUsuariosQueryDto {
  @IsOptional()
  @IsIn(ROLES_USUARIO)
  rol?: RolUsuario;

  @IsOptional()
  @IsIn(ESTADOS_FILTRO_USUARIO)
  estado?: EstadoFiltroUsuario;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  buscar?: string;
}
