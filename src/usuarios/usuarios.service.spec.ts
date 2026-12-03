import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { UsuariosService } from './usuarios.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import type { PasswordService } from '../auth/password.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('UsuariosService registro vinculado', () => {
  let service: UsuariosService;
  let prisma: any;
  let tx: {
    docente: { findFirst: jest.Mock; updateMany: jest.Mock };
    tutor: { findFirst: jest.Mock; updateMany: jest.Mock };
    usuario: { create: jest.Mock };
  };
  let passwords: { hash: jest.Mock };

  const actual: UsuarioAutenticado = {
    sub: 5,
    escuelaId: 3,
    rol: 'ADMINISTRADOR',
  };

  beforeEach(() => {
    tx = {
      docente: {
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      tutor: {
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      usuario: {
        create: jest.fn(),
      },
    };
    prisma = {
      usuario: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest
        .fn()
        .mockImplementation((callback: any) => callback(tx)),
    };
    passwords = {
      hash: jest.fn().mockResolvedValue('hash-guardado'),
    };

    service = new UsuariosService(
      prisma as PrismaService,
      passwords as unknown as PasswordService,
    );
  });

  it('rejects a teacher profile from another school', async () => {
    tx.docente.findFirst.mockResolvedValue(null);
    const dto: CrearUsuarioDto = {
      rol: 'DOCENTE',
      perfilId: 99,
      password: 'Registro-2026!',
    };

    await expect(service.crear(actual, dto)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(tx.docente.findFirst).toHaveBeenCalledWith({
      where: {
        id: 99,
        escuelaId: 3,
        estado: 'ACTIVO',
        correo: { not: null },
      },
      select: { id: true, correo: true, usuarioId: true },
    });
    expect(tx.usuario.create).not.toHaveBeenCalled();
  });

  it('rejects a profile that already has a linked user', async () => {
    tx.docente.findFirst.mockResolvedValue({
      id: 1,
      correo: 'elena.cruz@demo.kgm.test',
      usuarioId: 2,
    });
    const dto: CrearUsuarioDto = {
      rol: 'DOCENTE',
      perfilId: 1,
      password: 'Registro-2026!',
    };

    await expect(service.crear(actual, dto)).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(tx.usuario.create).not.toHaveBeenCalled();
    expect(tx.docente.updateMany).not.toHaveBeenCalled();
  });

  it('links a teacher profile from the authenticated school', async () => {
    tx.docente.findFirst.mockResolvedValue({
      id: 1,
      correo: 'elena.cruz@demo.kgm.test',
      usuarioId: null,
    });
    tx.usuario.create.mockResolvedValue({
      id: 8,
      escuelaId: 3,
      email: 'elena.cruz@demo.kgm.test',
      rol: 'DOCENTE',
      createdAt: null,
    });
    tx.docente.updateMany.mockResolvedValue({ count: 1 });
    const dto: CrearUsuarioDto = {
      rol: 'DOCENTE',
      perfilId: 1,
      password: 'Registro-2026!',
    };

    const resultado = await service.crear(actual, dto);

    expect(passwords.hash).toHaveBeenCalledWith('Registro-2026!');
    expect(tx.usuario.create).toHaveBeenCalledWith({
      data: {
        escuelaId: 3,
        email: 'elena.cruz@demo.kgm.test',
        password: 'hash-guardado',
        rol: 'DOCENTE',
      },
      select: {
        id: true,
        escuelaId: true,
        email: true,
        rol: true,
        createdAt: true,
      },
    });
    expect(tx.docente.updateMany).toHaveBeenCalledWith({
      where: {
        id: 1,
        escuelaId: 3,
        usuarioId: null,
        estado: 'ACTIVO',
      },
      data: { usuarioId: 8 },
    });
    expect(resultado).toEqual({
      id: 8,
      escuelaId: 3,
      email: 'elena.cruz@demo.kgm.test',
      rol: 'DOCENTE',
      createdAt: null,
    });
  });

  it('links a tutor profile from the authenticated school', async () => {
    tx.tutor.findFirst.mockResolvedValue({
      id: 2,
      correo: 'tutor@demo.kgm.test',
      usuarioId: null,
    });
    tx.usuario.create.mockResolvedValue({
      id: 9,
      escuelaId: 3,
      email: 'tutor@demo.kgm.test',
      rol: 'TUTOR',
      createdAt: null,
    });
    tx.tutor.updateMany.mockResolvedValue({ count: 1 });
    const dto: CrearUsuarioDto = {
      rol: 'TUTOR',
      perfilId: 2,
      password: 'Registro-2026!',
    };

    const resultado = await service.crear(actual, dto);

    expect(tx.tutor.findFirst).toHaveBeenCalledWith({
      where: {
        id: 2,
        escuelaId: 3,
        correo: { not: null },
      },
      select: { id: true, correo: true, usuarioId: true },
    });
    expect(tx.tutor.updateMany).toHaveBeenCalledWith({
      where: { id: 2, escuelaId: 3, usuarioId: null },
      data: { usuarioId: 9 },
    });
    expect(resultado.rol).toBe('TUTOR');
  });

  it('rejects self-deactivation', async () => {
    prisma.usuario.findFirst.mockResolvedValue({
      id: actual.sub,
      escuelaId: actual.escuelaId,
      activo: true,
    });

    await expect(service.actualizarEstado(actual, actual.sub, false)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('returns not found for a user from another school', async () => {
    prisma.usuario.findFirst.mockResolvedValue(null);

    await expect(service.actualizarEstado(actual, 99, false)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
