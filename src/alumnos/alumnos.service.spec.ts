import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AlumnosService } from './alumnos.service';

describe('AlumnosService assignments', () => {
  let service: AlumnosService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      escuela: { findUnique: jest.fn().mockResolvedValue({ id: 1 }) },
      alumno: { findFirst: jest.fn().mockResolvedValue({ id: 8 }) },
      alumnoGrupo: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    };
    service = new AlumnosService(prisma as PrismaService);
  });

  it('rejects a second active assignment even when it targets another cycle', async () => {
    prisma.alumnoGrupo.findFirst.mockResolvedValue({
      id: 12,
      grupo: { nombre: 'A', grado: { nombre: '3ro' } },
      ciclo: {
        nombre: '2026-2027',
        fechaInicio: new Date('2026-08-01T00:00:00.000Z'),
        fechaFin: new Date('2027-06-30T00:00:00.000Z'),
      },
    });

    await expect(
      service.crearAsignacion(8, 1, {
        cicloId: 3,
        gradoId: 4,
        grupoId: 5,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.alumnoGrupo.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { alumnoId: 8, escuelaId: 1, activo: true },
      }),
    );
    expect(prisma.alumnoGrupo.create).not.toHaveBeenCalled();
  });
});


describe('AlumnosService automatic registration', () => {
  let service: AlumnosService;
  let prisma: any;
  let tx: any;

  const dto = {
    escuelaId: 1,
    nombre: 'Juan',
    apellidoPaterno: 'Perez',
    apellidoMaterno: 'Lopez',
    curp: 'PELJ150101HSRRPN09',
    fechaNacimiento: '2015-01-01',
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        { consecutivo: BigInt(1) },
      ]),
      alumno: {
        create: jest.fn().mockResolvedValue({ id: 17 }),
      },
    };

    prisma = {
      escuela: {
        findUnique: jest.fn().mockResolvedValue({ id: 1 }),
      },
      alumno: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(
        async (callback: any) => callback(tx),
      ),
    };

    service = new AlumnosService(prisma as PrismaService);

    jest.spyOn(service, 'obtenerPorId')
      .mockResolvedValue({ id: 17 } as any);
  });

  it('generates a registration number automatically', async () => {
    await service.crear(dto);

    expect(tx.alumno.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          matricula: 'A-JPL-001',
          curp: dto.curp,
        }),
      }),
    );
  });

  it('ignores a manually supplied registration number', async () => {
    tx.$queryRaw.mockResolvedValue([
      { consecutivo: BigInt(2) },
    ]);

    await service.crear({
      ...dto,
      matricula: 'MANUAL-123',
    });

    expect(tx.alumno.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          matricula: 'A-JPL-002',
        }),
      }),
    );
  });

  it('rejects duplicate CURP before creating a student', async () => {
    prisma.alumno.findFirst.mockResolvedValue({ id: 17 });

    await expect(service.crear(dto))
      .rejects.toBeInstanceOf(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.alumno.create).not.toHaveBeenCalled();
  });

  it('normalizes CURP to uppercase', async () => {
    await service.crear({
      ...dto,
      curp: dto.curp.toLowerCase(),
    });

    expect(prisma.alumno.findFirst).toHaveBeenCalledWith({
      where: { curp: dto.curp },
    });

    expect(tx.alumno.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          curp: dto.curp,
        }),
      }),
    );
  });

  it('supports students without a maternal surname', async () => {
    await service.crear({
      ...dto,
      apellidoMaterno: undefined,
    });

    expect(tx.alumno.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          matricula: 'A-JP-001',
          apellidoMaterno: null,
        }),
      }),
    );
  });
});
