import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class AsociarTutorAlumnoDto {
  @IsInt()
  @Min(1)
  alumnoId!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  parentesco!: string;

  @IsOptional()
  esPrincipal?: boolean;
}