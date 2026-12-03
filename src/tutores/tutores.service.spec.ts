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
    tutor: { findFirst: jest.fn() },
    alumnoTutor: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    asignacionAcademica: { findMany: jest.fn() },
  };
  const service = new TutoresService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.tutor.findFirst.mockResolvedValue({ id: 7 });
    prisma.alumnoTutor.findMany.mockResolvedValue([]);
    prisma.alumnoTutor.findFirst.mockResolvedValue(null);
    prisma.asignacionAcademica.findMany.mockResolvedValue([]);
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
});
