import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';

export class ConsultarKardexQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  cicloId?: number;

  @IsIn(['TODOS', 'APROBADO', 'EN_CURSO'])
  @IsOptional()
  estado?: 'TODOS' | 'APROBADO' | 'EN_CURSO';
}