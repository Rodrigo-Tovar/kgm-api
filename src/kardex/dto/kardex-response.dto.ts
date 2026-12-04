export class KardexCalificacionDto {
  periodo!: string;
  valor!: number;
}

export class KardexMateriaDto {
  id!: number;
  clave!: string;
  nombre!: string;
  calificaciones!: KardexCalificacionDto[];
  promedio!: number;
}

export class KardexCicloDto {
  id!: number;
  nombre!: string;
  fechaInicio!: string;
  fechaFin!: string;
  materias!: KardexMateriaDto[];
  promedioGeneral!: number;
  estado!: 'CONCLUIDO' | 'EN_CURSO';
  grado!: string | null;
  grupo!: string | null;
}

export class KardexAlumnoDto {
  id!: number;
  nombre!: string;
  matricula!: string;
  grupo!: string | null;
}

export class KardexResponseDto {
  alumno!: KardexAlumnoDto;
  ciclos!: KardexCicloDto[];
  resumen!: {
    totalCiclos: number;
    ciclosConcluidos: number;
    ciclosEnCurso: number;
  };
}
