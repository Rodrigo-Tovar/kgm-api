import { NotFoundException } from '@nestjs/common';
import type { PasswordService } from '../auth/password.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import type { PrismaService } from '../prisma/prisma.service';
import { UsuariosService } from './usuarios.service';

describe('UsuariosService roles y pertenencia', () => {
  let service: UsuariosService;
  let prisma: any;

  const admin: UsuarioAutenticado = {
    sub: 5,
    escuelaId: 3,
    rol: 'ADMINISTRADOR',
  };

  const usuarioDocente = {
    id: 9,
    escuelaId: 3,
    email: 'elena@escuela.edu.mx',
    rol: 'DOCENTE',
    tokenVersion: 0,
    createdAt: null,
    administrador: null,
    docente: {
      nombre: 'Elena',
      apellidoPaterno: 'Cruz',
      apellidoMaterno: 'Sánchez',
    },
    tutor: null,
  };

  beforeEach(() => {
    prisma = {
      usuario: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };
    const passwords = { hash: jest.fn() };
    service = new UsuariosService(
      prisma as PrismaService,
      passwords as unknown as PasswordService,
    );
  });

  it('scopes the user list to the authenticated school', async () => {
    prisma.usuario.findMany.mockResolvedValue([usuarioDocente]);

    const resultado = await service.listarUsuarios(admin, {
      rol: 'DOCENTE',
      estado: 'ACTIVO',
      buscar: 'Elena',
    });

    expect(prisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          escuelaId: 3,
          rol: 'DOCENTE',
        }),
      }),
    );
    expect(resultado[0]).toEqual(
      expect.objectContaining({
        id: 9,
        nombre: 'Elena Cruz Sánchez',
        rol: 'DOCENTE',
        estado: 'ACTIVO',
      }),
    );
  });

  it('does not expose inactive users before HU-4.5 defines account status', async () => {
    const resultado = await service.listarUsuarios(admin, { estado: 'INACTIVO' });
    expect(resultado).toEqual([]);
    expect(prisma.usuario.findMany).not.toHaveBeenCalled();
  });

  it('rejects changing a user that belongs to another school', async () => {
    prisma.usuario.findFirst.mockResolvedValue(null);

    await expect(
      service.actualizarRol(admin, 99, 'ADMINISTRADOR'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.usuario.findFirst).toHaveBeenCalledWith({
      where: { id: 99, escuelaId: 3 },
      include: { administrador: true, docente: true, tutor: true },
    });
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('updates the role and invalidates tokens from the previous role immediately', async () => {
    prisma.usuario.findFirst.mockResolvedValue(usuarioDocente);
    prisma.usuario.update.mockResolvedValue({
      ...usuarioDocente,
      rol: 'ADMINISTRADOR',
      tokenVersion: 1,
    });

    const resultado = await service.actualizarRol(admin, 9, 'ADMINISTRADOR');

    expect(prisma.usuario.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: {
        rol: 'ADMINISTRADOR',
        tokenVersion: { increment: 1 },
      },
      include: { administrador: true, docente: true, tutor: true },
    });
    expect(resultado).toEqual(
      expect.objectContaining({
        rol: 'ADMINISTRADOR',
        sesionAnteriorRevocada: true,
      }),
    );
  });
});
