import { NotFoundException } from '@nestjs/common';
import { TutoresService } from './tutores.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { UsuarioAutenticado } from '../auth/auth.types';

describe('HU-8.2 - Consulta de reportes del alumno', () => {
  const prisma = {
    tutor: { findFirst: jest.fn() },
    alumnoTutor: { findFirst: jest.fn() },
    reporteAlumno: { findMany: jest.fn() },
  };

  const usuario = {
    sub: 10,
    escuelaId: 1,
    rol: 'TUTOR',
  } as UsuarioAutenticado;

  const alumno = {
    id: 6,
    nombre: 'Alumno de prueba',
    matricula: 'DEMO-006',
  };

  const reporte = {
    id: 1,
    tipo: 'Conducta',
    asunto: 'Reporte de prueba',
    descripcion: 'Registro ficticio para validar HU-8.2.',
    estado: 'En seguimiento',
    fecha: new Date('2026-10-14'),
    updatedAt: new Date('2026-10-14T15:30:00Z'),
    ciclo: {
      id: 1,
      nombre: '2026-2027',
      fechaInicio: new Date('2026-08-01'),
      fechaFin: new Date('2027-07-01'),
    },
    docente: {
      nombre: 'Docente',
      apellidoPaterno: 'Demo',
      apellidoMaterno: null,
    },
  };

  let service: TutoresService;

  beforeEach(() => {
    jest.resetAllMocks();

    service = new TutoresService(
      prisma as unknown as PrismaService,
    );

    prisma.tutor.findFirst.mockResolvedValue({ id: 3 });
    prisma.alumnoTutor.findFirst.mockResolvedValue({ alumno });
    prisma.reporteAlumno.findMany.mockResolvedValue([reporte]);
  });

  it('consulta los reportes de un alumno vinculado', async () => {
    const resultado = await service.obtenerReportesVinculado(
      usuario, 6,
    );

    expect(resultado).toHaveLength(1);
    expect(resultado[0].asunto).toBe(reporte.asunto);
    expect(resultado[0].descripcion).toBe(reporte.descripcion);
    expect(resultado[0].docente).toBe('Docente Demo');
    expect(resultado[0].estado).toBe(reporte.estado);
  });

  it('devuelve un arreglo vacio cuando no hay reportes', async () => {
    prisma.reporteAlumno.findMany.mockResolvedValue([]);

    await expect(
      service.obtenerReportesVinculado(usuario, 6),
    ).resolves.toEqual([]);
  });

  it('rechaza la consulta de un alumno no vinculado', async () => {
    prisma.alumnoTutor.findFirst.mockResolvedValue(null);

    await expect(
      service.obtenerReportesVinculado(usuario, 99),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.reporteAlumno.findMany).not.toHaveBeenCalled();
  });

  it('rechaza una cuenta sin perfil de tutor', async () => {
    prisma.tutor.findFirst.mockResolvedValue(null);

    await expect(
      service.obtenerReportesVinculado(usuario, 6),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.reporteAlumno.findMany).not.toHaveBeenCalled();
  });

  it('restringe la consulta a la escuela autenticada', async () => {
    await service.obtenerReportesVinculado(usuario, 6);

    expect(prisma.alumnoTutor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          alumnoId: 6,
          tutorId: 3,
          escuelaId: 1,
          alumno: { escuelaId: 1 },
        }),
      }),
    );

    expect(prisma.reporteAlumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          alumnoId: 6,
          escuelaId: 1,
          ciclo: { escuelaId: 1 },
          OR: [
            { docenteId: null },
            { docente: { escuelaId: 1 } },
          ],
        }),
      }),
    );
  });

  it('solicita los reportes ordenados del mas reciente al antiguo', async () => {
    await service.obtenerReportesVinculado(usuario, 6);

    expect(prisma.reporteAlumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { fecha: 'desc' },
          { id: 'desc' },
        ],
      }),
    );
  });

  it('permite reportes administrativos sin docente asociado', async () => {
    prisma.reporteAlumno.findMany.mockResolvedValue([
      {
        ...reporte,
        tipo: 'Administrativo',
        docente: null,
      },
    ]);

    const resultado = await service.obtenerReportesVinculado(
      usuario, 6,
    );

    expect(resultado[0].docente).toBeNull();
    expect(resultado[0].tipo).toBe('Administrativo');
  });
});