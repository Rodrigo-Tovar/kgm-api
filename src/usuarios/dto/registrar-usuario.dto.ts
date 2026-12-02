import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const ROLES_REGISTRABLES = ['DOCENTE', 'TUTOR'] as const;

export class RegistrarUsuarioDto {
  @IsIn(ROLES_REGISTRABLES)
  rol!: (typeof ROLES_REGISTRABLES)[number];

  @Type(() => Number)
  @IsInt()
  @Min(1)
  perfilId!: number;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}
