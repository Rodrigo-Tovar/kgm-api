import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { KardexService } from './kardex.service';

describe('KardexService', () => {
  const tutor: UsuarioAutenticado = {
    sub: 5,
    escuelaId: 3,
    rol: 'TUTOR',
  };
  const administrador: UsuarioAutenticado = {
    sub: 9,
    escuelaId: 3,
    rol: 'ADMINISTRADOR',
  };
  const prisma = {
    alumno: { findFirst: jest.fn() },
    docente: { findFirst: jest.fn() },
    asignacionAcademica: { findFirst: jest.fn() },
  };
  const service = new KardexService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.docente.findFirst.mockResolvedValue(null);
    prisma.asignacionAcademica.findFirst.mockResolvedValue(null);
  });

  it('permite a un administrador consultar un alumno de su escuela', async () => {
    prisma.alumno.findFirst.mockResolvedValue({
      id: 12, matricula: 'MAT-12', nombre: 'Ana', apellidoPaterno: 'García', apellidoMaterno: null,
      alumnotutor: [], alumnogrupo: [], calificacion: [],
    });
    await expect(service.obtenerKardex(administrador, 12)).resolves.toMatchObject({
      alumno: { id: 12 }, resumen: { totalCiclos: 0 },
    });
  });

  it('devuelve el kardex del alumno vinculado al tutor', async () => {
    prisma.alumno.findFirst.mockResolvedValue({
      id: 12,
      matricula: 'MAT-12',
      nombre: 'Ana',
      apellidoPaterno: 'Garc�a',
      apellidoMaterno: 'L�pez',
      alumnotutor: [{ id: 20 }],
      alumnogrupo: [{
        activo: true,
        grupo: { nombre: 'A', grado: { nombre: '4°' } },
        ciclo: {
          id: 2,
          nombre: '2026-2027',
          fechaInicio: new Date('2026-08-01'),
          fechaFin: new Date('2027-07-31'),
          estado: 'Activo',
        },
      }],
      calificacion: [
        {
          periodo: '2',
          valor: 8.5,
          asignacionAcademica: {
            ciclo: {
              id: 2,
              nombre: '2026-2027',
              fechaInicio: new Date('2026-08-01'),
              fechaFin: new Date('2027-07-31'),
            },
            materia: { id: 4, clave: 'MAT', nombre: 'Matem�ticas' },
          },
        },
        {
          periodo: '1',
          valor: 9,
          asignacionAcademica: {
            ciclo: {
              id: 2,
              nombre: '2026-2027',
              fechaInicio: new Date('2026-08-01'),
              fechaFin: new Date('2027-07-31'),
            },
            materia: { id: 4, clave: 'MAT', nombre: 'Matem�ticas' },
          },
        },
      ],
    });

    await expect(service.obtenerKardex(tutor, 12)).resolves.toEqual({
      alumno: { id: 12, nombre: 'Ana Garc�a L�pez', matricula: 'MAT-12', grupo: 'A' },
      ciclos: [
        {
          id: 2,
          nombre: '2026-2027',
          fechaInicio: '2026-08-01T00:00:00.000Z',
          fechaFin: '2027-07-31T00:00:00.000Z',
          materias: [
            {
              id: 4,
              clave: 'MAT',
              nombre: 'Matem�ticas',
              calificaciones: [
                { periodo: '1', valor: 9 },
                { periodo: '2', valor: 8.5 },
              ],
              promedio: 8.75,
            },
          ],
          promedioGeneral: 8.75,
          estado: 'EN_CURSO',
          grado: '4°',
          grupo: 'A',
        },
      ],
      resumen: { totalCiclos: 1, ciclosConcluidos: 0, ciclosEnCurso: 1 },
    });
    expect(prisma.alumno.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.alumno.findFirst.mock.calls[0][0].where).toEqual({
      id: 12,
      escuelaId: 3,
    });
  });

  it('responde 403 cuando el tutor no est� vinculado al alumno', async () => {
    prisma.alumno.findFirst.mockResolvedValue({
      id: 12,
      matricula: 'MAT-12',
      nombre: 'Ana',
      apellidoPaterno: 'Garc�a',
      apellidoMaterno: null,
      alumnotutor: [],
      alumnogrupo: [],
      calificacion: [],
    });

    await expect(service.obtenerKardex(tutor, 12)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('responde 404 cuando el alumno pertenece a otra escuela', async () => {
    prisma.alumno.findFirst.mockResolvedValue(null);

    await expect(service.obtenerKardex(administrador, 12)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.alumno.findFirst.mock.calls[0][0].where).toEqual({
      id: 12,
      escuelaId: 3,
    });
  });

  it('devuelve ciclos vac�os cuando el alumno no tiene calificaciones', async () => {
    prisma.alumno.findFirst.mockResolvedValue({
      id: 12,
      matricula: 'MAT-12',
      nombre: 'Ana',
      apellidoPaterno: 'Garc�a',
      apellidoMaterno: null,
      alumnotutor: [],
      alumnogrupo: [],
      calificacion: [],
    });

    await expect(service.obtenerKardex(administrador, 12)).resolves.toEqual({
      alumno: { id: 12, nombre: 'Ana Garc�a', matricula: 'MAT-12', grupo: null },
      ciclos: [],
      resumen: { totalCiclos: 0, ciclosConcluidos: 0, ciclosEnCurso: 0 },
    });
  });
});
