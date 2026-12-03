import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CrearMateriaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  escuelaId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  gradoId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  numeroPeriodos!: number;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MaxLength(50)
  clave!: string;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MaxLength(150)
  nombre!: string;
}
