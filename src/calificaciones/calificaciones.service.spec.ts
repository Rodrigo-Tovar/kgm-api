import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CalificacionesService } from './calificaciones.service';

describe('CalificacionesService', () => {
  let service: CalificacionesService;
  let prisma: any;
  let tx: any;

  const docente: UsuarioAutenticado = {
    sub: 22,
    escuelaId: 1,
    rol: 'DOCENTE',
  };
  const asignacion = {
    id: 8,
    escuelaId: 1,
    cicloId: 4,
    grupoId: 6,
    docenteId: 10,
    ciclo: {
      nombre: '2026-2027',
      fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
      fechaFin: new Date('2027-06-30T00:00:00.000Z'),
    },
    grupo: { nombre: 'A', grado: { nombre: '1ro' } },
    materia: { nombre: 'Español' },
    docente: {
      nombre: 'Ana',
      apellidoPaterno: 'Pérez',
      apellidoMaterno: 'López',
    },
  };

  beforeEach(() => {
    tx = {
      calificacion: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      periodoEvaluacion: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      historialCalificacion: { create: jest.fn() },
    };
    prisma = {
      asignacionAcademica: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      periodoEvaluacion: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      alumnoGrupo: { findMany: jest.fn() },
      calificacion: { findMany: jest.fn() },
      historialCalificacion: { findMany: jest.fn() },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    service = new CalificacionesService(prisma as PrismaService);
  });

  it('solo lista las asignaciones del docente autenticado', async () => {
    prisma.asignacionAcademica.findMany.mockResolvedValue([]);

    await service.obtenerOpciones(docente);

    expect(prisma.asignacionAcademica.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          escuelaId: 1,
          docente: { usuarioId: 22, estado: 'ACTIVO' },
        },
      }),
    );
  });

  it('rechaza cambios cuando el periodo está cerrado', async () => {
    prisma.asignacionAcademica.findFirst.mockResolvedValue(asignacion);
    prisma.periodoEvaluacion.findFirst.mockResolvedValue({
      id: 13,
      numero: 1,
      abierto: false,
    });

    await expect(
      service.actualizarCalificaciones(docente, 8, 13, [
        { alumnoId: 25, valor: 8 },
      ]),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('guarda el valor anterior y nuevo en el historial', async () => {
    prisma.asignacionAcademica.findFirst.mockResolvedValue(asignacion);
    prisma.periodoEvaluacion.findFirst.mockResolvedValue({
      id: 13,
      numero: 1,
      abierto: true,
    });
    prisma.alumnoGrupo.findMany.mockResolvedValue([{ alumnoId: 25 }]);
    tx.calificacion.findUnique.mockResolvedValue({
      id: 31,
      valor: 6,
      observaciones: 'Reforzar el tema',
    });

    const resultado = await service.actualizarCalificaciones(docente, 8, 13, [
      { alumnoId: 25, valor: 8, observaciones: 'Buen avance' },
    ]);

    expect(tx.historialCalificacion.create).toHaveBeenCalledWith({
      data: {
        escuelaId: 1,
        asignacionAcademicaId: 8,
        alumnoId: 25,
        periodo: 'Periodo 1',
        valorAnterior: 6,
        valorNuevo: 8,
        observacionesAnteriores: 'Reforzar el tema',
        observacionesNuevas: 'Buen avance',
        actorUsuarioId: 22,
      },
    });
    expect(tx.calificacion.update).toHaveBeenCalledWith({
      where: { id: 31 },
      data: { valor: 8, observaciones: 'Buen avance' },
    });
    expect(resultado.actualizadas).toBe(1);
  });

  it('rechaza alumnos que no pertenecen a la asignación', async () => {
    prisma.asignacionAcademica.findFirst.mockResolvedValue(asignacion);
    prisma.periodoEvaluacion.findFirst.mockResolvedValue({
      id: 13,
      numero: 1,
      abierto: true,
    });
    prisma.alumnoGrupo.findMany.mockResolvedValue([]);

    await expect(
      service.actualizarCalificaciones(docente, 8, 13, [
        { alumnoId: 999, valor: 7 },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
