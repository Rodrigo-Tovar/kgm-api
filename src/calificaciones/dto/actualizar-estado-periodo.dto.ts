import { IsBoolean } from 'class-validator';

export class ActualizarEstadoPeriodoDto {
  @IsBoolean()
  abierto!: boolean;
}
