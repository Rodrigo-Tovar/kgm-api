import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class ConsultarCalificacionesTutorQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cicloId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  numeroPeriodo!: number;
}
