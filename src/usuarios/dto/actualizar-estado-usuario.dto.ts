import { IsBoolean } from 'class-validator';

export class ActualizarEstadoUsuarioDto {
  @IsBoolean()
  activo!: boolean;
}
