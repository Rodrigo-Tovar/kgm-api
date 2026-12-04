import { NotFoundException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { TutoresService } from './tutores.service';

describe('TutoresService acceso a estudiantes vinculados', () => {
  const usuario: UsuarioAutenticado = {
    sub: 5,
    escuelaId: 3,
    rol: 'TUTOR',
  };

  const prisma = {
    tutor: { findFirst: jest.fn(), create: jest.fn() },
    alumno: { findFirst: jest.fn() },
    alumnoTutor: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    alumnoGrupo: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    asignacionAcademica: { findMany: jest.fn() },
    calificacion: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const alumno = {
    id: 12,
    matricula: 'KGM-12',
    nombre: 'Ana',
    apellidoPaterno: 'García',
    apellidoMaterno: 'López',
  };
  const service = new TutoresService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.tutor.findFirst.mockResolvedValue({ id: 7 });
    prisma.alumnoTutor.findMany.mockResolvedValue([]);
    prisma.alumnoTutor.findFirst.mockResolvedValue(null);
    prisma.alumnoGrupo.findMany.mockResolvedValue([]);
    prisma.alumnoGrupo.findFirst.mockResolvedValue(null);
    prisma.asignacionAcademica.findMany.mockResolvedValue([]);
    prisma.calificacion.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation((callback: any) => callback(prisma));
    prisma.alumno.findFirst.mockResolvedValue({ id: 12 });
  });

  it('asocia un tutor existente sin crear otro tutor', async () => {
    prisma.tutor.findFirst.mockResolvedValue({ id: 7 });
    prisma.alumnoTutor.findFirst.mockResolvedValue(null);
    prisma.alumnoTutor.updateMany.mockResolvedValue({ count: 0 });
    prisma.alumnoTutor.create = jest.fn().mockResolvedValue({ id: 30 });

    await service.asociarAlumno(7, { alumnoId: 12, parentesco: 'Madre' }, 3);

    expect(prisma.alumnoTutor.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { tutorId: 7, alumnoId: 12, escuelaId: 3, parentesco: 'Madre', esPrincipal: true },
    }));
    expect(prisma.tutor.create).not.toHaveBeenCalled();
  });

  it('lista solo las relaciones del tutor y la escuela autenticados', async () => {
    const fechaIngreso = new Date('2026-08-08T10:00:00.000Z');
    prisma.alumnoTutor.findMany.mockResolvedValue([
      {
        alumno: {
          id: 12,
          nombre: 'Ana',
          apellidoPaterno: 'García',
          apellidoMaterno: 'López',
          curp: 'GALA160101MDFRPN07',
          createdAt: fechaIngreso,
          alumnogrupo: [
            {
              grupoId: 4,
              cicloId: 2,
              createdAt: fechaIngreso,
              grupo: {
                nombre: 'A',
                grado: { nombre: 'Quinto' },
              },
              ciclo: {
                nombre: '2026-2027',
                fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
                fechaFin: new Date('2027-07-01T00:00:00.000Z'),
              },
            },
          ],
        },
      },
    ]);
    prisma.asignacionAcademica.findMany.mockResolvedValue([
      {
        grupoId: 4,
        cicloId: 2,
        docente: {
          nombre: 'Elena',
          apellidoPaterno: 'Cruz',
          apellidoMaterno: 'Sánchez',
        },
      },
    ]);

    const resultado = await service.listarAlumnosVinculados(usuario);

    expect(prisma.tutor.findFirst).toHaveBeenCalledWith({
      where: { usuarioId: 5, escuelaId: 3 },
      select: { id: true },
    });
    expect(prisma.alumnoTutor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tutorId: 7,
          escuelaId: 3,
          alumno: { escuelaId: 3 },
        },
      }),
    );
    expect(resultado).toEqual([
      {
        id: 12,
        nombre: 'Ana García López',
        curp: 'GALA160101MDFRPN07',
        estado: 'Activo',
        grado: 'Quinto',
        grupo: 'A',
        ciclo: '2026-2027',
        docentesAsignados: ['Elena Cruz Sánchez'],
        ultimaActualizacion: fechaIngreso.toISOString(),
      },
    ]);
  });

  it('no devuelve el detalle de un estudiante que no está vinculado', async () => {
    await expect(service.obtenerAlumnoVinculado(usuario, 99)).rejects.toThrow(
      NotFoundException,
    );

    expect(prisma.alumnoTutor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tutorId: 7,
          alumnoId: 99,
          escuelaId: 3,
          alumno: { escuelaId: 3 },
        },
      }),
    );
  });

  it('rechaza cuentas que no tienen un perfil de tutor vinculado', async () => {
    prisma.tutor.findFirst.mockResolvedValue(null);

    await expect(service.listarAlumnosVinculados(usuario)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.alumnoTutor.findMany).not.toHaveBeenCalled();
  });

  it('no consulta opciones de calificaciones para un alumno no vinculado', async () => {
    await expect(
      service.obtenerOpcionesCalificacionesVinculado(usuario, 99),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.alumnoTutor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tutorId: 7,
          alumnoId: 99,
          escuelaId: 3,
          alumno: { escuelaId: 3 },
        },
      }),
    );
    expect(prisma.alumnoGrupo.findMany).not.toHaveBeenCalled();
  });

  it('devuelve ciclos históricos con sus periodos configurados', async () => {
    prisma.alumnoTutor.findFirst.mockResolvedValue({ alumno });
    prisma.alumnoGrupo.findMany.mockResolvedValue([
      {
        grupoId: 4,
        cicloId: 2,
        activo: true,
        grupo: {
          id: 4,
          nombre: 'A',
          grado: { id: 5, nombre: 'Quinto' },
        },
        ciclo: {
          id: 2,
          nombre: '2026-2027',
          fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
          fechaFin: new Date('2027-07-01T00:00:00.000Z'),
          estado: 'Activo',
        },
      },
      {
        grupoId: 3,
        cicloId: 1,
        activo: false,
        grupo: {
          id: 3,
          nombre: 'B',
          grado: { id: 4, nombre: 'Cuarto' },
        },
        ciclo: {
          id: 1,
          nombre: null,
          fechaInicio: new Date('2025-08-01T00:00:00.000Z'),
          fechaFin: new Date('2026-07-01T00:00:00.000Z'),
          estado: 'Cerrado',
        },
      },
    ]);
    prisma.asignacionAcademica.findMany.mockResolvedValue([
      {
        grupoId: 4,
        cicloId: 2,
        periodoEvaluacion: [{ numero: 2 }, { numero: 1 }],
      },
      { grupoId: 3, cicloId: 1, periodoEvaluacion: [{ numero: 1 }] },
    ]);

    const resultado =
      await service.obtenerOpcionesCalificacionesVinculado(usuario, 12);

    expect(prisma.alumnoGrupo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          alumnoId: 12,
          escuelaId: 3,
          grupo: { escuelaId: 3 },
          ciclo: { escuelaId: 3 },
        },
      }),
    );
    expect(resultado.alumno).toEqual({
      id: 12,
      nombre: 'Ana García López',
    });
    expect(resultado.ciclos).toEqual([
      {
        id: 2,
        nombre: '2026-2027',
        fechaInicio: '2026-08-01T00:00:00.000Z',
        fechaFin: '2027-07-01T00:00:00.000Z',
        estado: 'Activo',
        inscripcionActiva: true,
        grado: { id: 5, nombre: 'Quinto' },
        grupo: { id: 4, nombre: 'A' },
        periodos: [
          { numero: 1, nombre: 'Periodo 1' },
          { numero: 2, nombre: 'Periodo 2' },
        ],
      },
      {
        id: 1,
        nombre: '2025-2026',
        fechaInicio: '2025-08-01T00:00:00.000Z',
        fechaFin: '2026-07-01T00:00:00.000Z',
        estado: 'Cerrado',
        inscripcionActiva: false,
        grado: { id: 4, nombre: 'Cuarto' },
        grupo: { id: 3, nombre: 'B' },
        periodos: [{ numero: 1, nombre: 'Periodo 1' }],
      },
    ]);
  });

  it('consulta la calificación del periodo y calcula el resumen sin ocultar materias pendientes', async () => {
    prisma.alumnoTutor.findFirst.mockResolvedValue({ alumno });
    prisma.alumnoGrupo.findFirst.mockResolvedValue({
      grupoId: 4,
      activo: false,
      grupo: {
        id: 4,
        nombre: 'A',
        grado: { id: 5, nombre: 'Quinto' },
      },
      ciclo: {
        id: 2,
        nombre: '2026-2027',
        fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
        fechaFin: new Date('2027-07-01T00:00:00.000Z'),
        estado: 'Cerrado',
      },
    });
    prisma.asignacionAcademica.findMany.mockResolvedValue([
      {
        id: 101,
        materia: { id: 31, clave: 'MAT-05', nombre: 'Matemáticas' },
        periodoEvaluacion: [{ id: 901, abierto: false }],
      },
      {
        id: 102,
        materia: { id: 32, clave: 'ESP-05', nombre: 'Español' },
        periodoEvaluacion: [{ id: 902, abierto: true }],
      },
      {
        id: 103,
        materia: { id: 33, clave: 'CIE-05', nombre: 'Ciencias Naturales' },
        periodoEvaluacion: [{ id: 903, abierto: true }],
      },
    ]);
    prisma.calificacion.findMany.mockResolvedValue([
      {
        asignacionAcademicaId: 101,
        valor: { toString: () => '8.25' },
        observaciones: 'Buen desempeño',
        fechaRegistro: new Date('2026-10-10T15:00:00.000Z'),
      },
      {
        asignacionAcademicaId: 103,
        valor: { toString: () => '0' },
        observaciones: null,
        fechaRegistro: new Date('2026-10-11T15:00:00.000Z'),
      },
    ]);

    const resultado = await service.obtenerCalificacionesVinculado(
      usuario,
      12,
      { cicloId: 2, numeroPeriodo: 1 },
    );

    expect(prisma.alumnoGrupo.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          alumnoId: 12,
          cicloId: 2,
          escuelaId: 3,
          grupo: { escuelaId: 3 },
          ciclo: { escuelaId: 3 },
        },
      }),
    );
    expect(prisma.asignacionAcademica.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          escuelaId: 3,
          cicloId: 2,
          grupoId: 4,
          periodoEvaluacion: { some: { numero: 1 } },
        },
      }),
    );
    expect(prisma.calificacion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          escuelaId: 3,
          alumnoId: 12,
          asignacionAcademicaId: { in: [101, 102, 103] },
          periodo: 'Periodo 1',
        },
      }),
    );
    expect(resultado.periodo).toEqual({
      numero: 1,
      nombre: 'Periodo 1',
    });
    expect(resultado.inscripcionActiva).toBe(false);
    expect(resultado.materias).toEqual([
      {
        id: 31,
        clave: 'MAT-05',
        nombre: 'Matemáticas',
        calificacion: 8.25,
        promedio: 8.3,
        estado: 'APROBADO',
        observaciones: 'Buen desempeño',
        fechaRegistro: '2026-10-10T15:00:00.000Z',
        periodoId: 901,
        periodoAbierto: false,
      },
      {
        id: 32,
        clave: 'ESP-05',
        nombre: 'Español',
        calificacion: null,
        promedio: null,
        estado: 'SIN_CALIFICAR',
        observaciones: null,
        fechaRegistro: null,
        periodoId: 902,
        periodoAbierto: true,
      },
      {
        id: 33,
        clave: 'CIE-05',
        nombre: 'Ciencias Naturales',
        calificacion: 0,
        promedio: 0,
        estado: 'EN_RIESGO',
        observaciones: null,
        fechaRegistro: '2026-10-11T15:00:00.000Z',
        periodoId: 903,
        periodoAbierto: true,
      },
    ]);
    expect(resultado.resumen).toEqual({
      totalMaterias: 3,
      materiasCalificadas: 2,
      promedioGeneral: 4.1,
      estadoGeneral: 'EN_RIESGO',
    });
  });

  it('marca el resumen general en riesgo aunque el promedio alcance 6', async () => {
    prisma.alumnoTutor.findFirst.mockResolvedValue({ alumno });
    prisma.alumnoGrupo.findFirst.mockResolvedValue({
      grupoId: 4,
      activo: true,
      grupo: {
        id: 4,
        nombre: 'A',
        grado: { id: 5, nombre: 'Quinto' },
      },
      ciclo: {
        id: 2,
        nombre: '2026-2027',
        fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
        fechaFin: new Date('2027-07-01T00:00:00.000Z'),
        estado: 'Activo',
      },
    });
    prisma.asignacionAcademica.findMany.mockResolvedValue([
      {
        id: 101,
        materia: { id: 31, clave: 'MAT-05', nombre: 'Matemáticas' },
        periodoEvaluacion: [{ id: 901, abierto: true }],
      },
      {
        id: 102,
        materia: { id: 32, clave: 'ESP-05', nombre: 'Español' },
        periodoEvaluacion: [{ id: 902, abierto: true }],
      },
    ]);
    prisma.calificacion.findMany.mockResolvedValue([
      {
        asignacionAcademicaId: 101,
        valor: { toString: () => '10' },
        observaciones: null,
        fechaRegistro: null,
      },
      {
        asignacionAcademicaId: 102,
        valor: { toString: () => '5' },
        observaciones: null,
        fechaRegistro: null,
      },
    ]);

    const resultado = await service.obtenerCalificacionesVinculado(
      usuario,
      12,
      { cicloId: 2, numeroPeriodo: 1 },
    );

    expect(resultado.resumen).toEqual({
      totalMaterias: 2,
      materiasCalificadas: 2,
      promedioGeneral: 7.5,
      estadoGeneral: 'EN_RIESGO',
    });
  });

  it('rechaza un periodo que no está configurado en ninguna materia', async () => {
    prisma.alumnoTutor.findFirst.mockResolvedValue({ alumno });
    prisma.alumnoGrupo.findFirst.mockResolvedValue({
      grupoId: 4,
      activo: true,
      grupo: {
        id: 4,
        nombre: 'A',
        grado: { id: 5, nombre: 'Quinto' },
      },
      ciclo: {
        id: 2,
        nombre: '2026-2027',
        fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
        fechaFin: new Date('2027-07-01T00:00:00.000Z'),
        estado: 'Activo',
      },
    });

    await expect(
      service.obtenerCalificacionesVinculado(usuario, 12, {
        cicloId: 2,
        numeroPeriodo: 3,
      }),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.calificacion.findMany).not.toHaveBeenCalled();
  });

  it('rechaza un ciclo sin inscripción del alumno antes de consultar notas', async () => {
    prisma.alumnoTutor.findFirst.mockResolvedValue({ alumno });

    await expect(
      service.obtenerCalificacionesVinculado(usuario, 12, {
        cicloId: 99,
        numeroPeriodo: 1,
      }),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.asignacionAcademica.findMany).not.toHaveBeenCalled();
    expect(prisma.calificacion.findMany).not.toHaveBeenCalled();
  });
});
