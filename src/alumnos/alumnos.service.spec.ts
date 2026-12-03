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


describe('PKGM-141 tutor relationship', () => {
  let service: AlumnosService;
  let prisma: any;
  let tx: any;

  const dto = {
    escuelaId: 1,
    nombre: 'Miguel',
    apellidoPaterno: 'Garcia',
    apellidoMaterno: 'Torres',
    curp: 'GATM150315HSRRRG09',
    fechaNacimiento: '2015-03-15',
    tutorId: 4,
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        { consecutivo: BigInt(3) },
      ]),
      alumno: {
        create: jest.fn().mockResolvedValue({ id: 19 }),
      },
      alumnoTutor: {
        create: jest.fn().mockResolvedValue({ id: 1 }),
      },
    };

    prisma = {
      escuela: {
        findUnique: jest.fn().mockResolvedValue({ id: 1 }),
      },
      alumno: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      tutor: {
        findFirst: jest.fn().mockResolvedValue({ id: 4 }),
      },
      $transaction: jest.fn(
        async (callback: any) => callback(tx),
      ),
    };

    service = new AlumnosService(prisma as PrismaService);

    jest.spyOn(service, 'obtenerPorId')
      .mockResolvedValue({ id: 19 } as any);
  });

  it('stores the relationship with the selected tutor', async () => {
    await service.crear({
      ...dto,
      tutorParentesco: 'Madre',
    });

    expect(tx.alumnoTutor.create).toHaveBeenCalledWith({
      data: {
        escuelaId: 1,
        alumnoId: 19,
        tutorId: 4,
        parentesco: 'Madre',
        esPrincipal: true,
      },
    });
  });

  it('rejects a tutor without a relationship', async () => {
    await expect(service.crear(dto))
      .rejects.toMatchObject({ status: 400 });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an invalid relationship', async () => {
    await expect(service.crear({
      ...dto,
      tutorParentesco: 'Invalido',
    })).rejects.toMatchObject({ status: 400 });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a relationship without a tutor', async () => {
    await expect(service.crear({
      ...dto,
      tutorId: undefined,
      tutorParentesco: 'Padre',
    })).rejects.toMatchObject({ status: 400 });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a tutor outside the school', async () => {
    prisma.tutor.findFirst.mockResolvedValue(null);

    await expect(service.crear({
      ...dto,
      tutorParentesco: 'Madre',
    })).rejects.toMatchObject({ status: 404 });

    expect(prisma.tutor.findFirst).toHaveBeenCalledWith({
      where: { id: 4, escuelaId: 1 },
      select: { id: true },
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
