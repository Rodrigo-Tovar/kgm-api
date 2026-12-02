import { IsIn } from 'class-validator';
import { ROLES_USUARIO, type RolUsuario } from '../../auth/auth.types';

export class ActualizarRolUsuarioDto {
  @IsIn(ROLES_USUARIO)
  rol!: RolUsuario;
}
