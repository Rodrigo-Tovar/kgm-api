import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

class CalificacionAlumnoDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  alumnoId!: number;

  @ValidateIf((_obj, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10)
  valor!: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observaciones?: string | null;
}

export class ActualizarCalificacionesDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CalificacionAlumnoDto)
  calificaciones!: CalificacionAlumnoDto[];
}
