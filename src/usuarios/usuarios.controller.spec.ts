import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { RegistroController } from './registro.controller';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

describe('UsuariosController authorization', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  const prisma = { usuario: { findUnique: jest.fn() } };
  const service = {
    listarUsuarios: jest.fn().mockResolvedValue([]),
    listarRoles: jest.fn().mockReturnValue([]),
    actualizarRol: jest.fn().mockResolvedValue({
      id: 9,
      nombre: 'Elena Cruz Sánchez',
      email: 'elena@escuela.edu.mx',
      rol: 'ADMINISTRADOR',
      estado: 'ACTIVO',
      createdAt: null,
      sesionAnteriorRevocada: true,
    }),
    listarOpciones: jest.fn().mockResolvedValue([]),
    crear: jest.fn().mockResolvedValue({
      id: 8,
      escuelaId: 3,
      email: 'docente@escuela.edu.mx',
      rol: 'DOCENTE',
      createdAt: null,
    }),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'unit-test-secret-with-at-least-32-bytes',
        }),
      ],
      controllers: [UsuariosController, RegistroController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: UsuariosService, useValue: service },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 0 });
  });

  async function token(rol: 'ADMINISTRADOR' | 'DOCENTE', tokenVersion = 0) {
    return jwtService.signAsync({
      sub: 5,
      escuelaId: 3,
      rol,
      tokenVersion,
    });
  }

  it('rejects unauthenticated requests before listing registration options', async () => {
    await request(app.getHttpServer())
      .get('/usuarios/opciones?rol=DOCENTE')
      .expect(401);

    expect(service.listarOpciones).not.toHaveBeenCalled();
  });

  it('rejects a signed non-administrator from registration endpoints', async () => {
    await request(app.getHttpServer())
      .get('/usuarios/opciones?rol=DOCENTE')
      .set('Authorization', `Bearer ${await token('DOCENTE')}`)
      .expect(403);

    expect(service.listarOpciones).not.toHaveBeenCalled();
  });

  it('uses the authenticated school for administrator option requests', async () => {
    await request(app.getHttpServer())
      .get('/usuarios/opciones?rol=TUTOR')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(200)
      .expect([]);

    expect(prisma.usuario.findUnique).toHaveBeenCalledWith({
      where: { id: 5 },
      select: { tokenVersion: true },
    });
    expect(service.listarOpciones).toHaveBeenCalledWith(3, 'TUTOR');
  });

  it('rejects a token whose tokenVersion no longer matches the database', async () => {
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 1 });

    await request(app.getHttpServer())
      .get('/usuarios/opciones?rol=TUTOR')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(401);

    expect(service.listarOpciones).not.toHaveBeenCalled();
  });

  it('rejects a token when the user no longer exists', async () => {
    prisma.usuario.findUnique.mockResolvedValue(null);

    await request(app.getHttpServer())
      .get('/usuarios/opciones?rol=TUTOR')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(401);

    expect(service.listarOpciones).not.toHaveBeenCalled();
  });

  it('rejects a token issued without tokenVersion', async () => {
    const tokenSinVersion = await jwtService.signAsync({
      sub: 5,
      escuelaId: 3,
      rol: 'ADMINISTRADOR',
    });

    await request(app.getHttpServer())
      .get('/usuarios/opciones?rol=TUTOR')
      .set('Authorization', `Bearer ${tokenSinVersion}`)
      .expect(401);

    expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    expect(service.listarOpciones).not.toHaveBeenCalled();
  });

  it('lists only through an authenticated administrator context', async () => {
    await request(app.getHttpServer())
      .get('/usuarios?rol=DOCENTE&estado=ACTIVO&buscar=Elena')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(200)
      .expect([]);

    expect(service.listarUsuarios).toHaveBeenCalledWith(
      { sub: 5, escuelaId: 3, rol: 'ADMINISTRADOR' },
      { rol: 'DOCENTE', estado: 'ACTIVO', buscar: 'Elena' },
    );
  });

  it('rejects a teacher trying to list or change roles', async () => {
    const auth = `Bearer ${await token('DOCENTE')}`;

    await request(app.getHttpServer())
      .get('/usuarios')
      .set('Authorization', auth)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/usuarios/9/rol')
      .set('Authorization', auth)
      .send({ rol: 'ADMINISTRADOR' })
      .expect(403);

    expect(service.listarUsuarios).not.toHaveBeenCalled();
    expect(service.actualizarRol).not.toHaveBeenCalled();
  });

  it('changes a role using the authenticated school context', async () => {
    const response = await request(app.getHttpServer())
      .patch('/usuarios/9/rol')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .send({ rol: 'ADMINISTRADOR' })
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({ rol: 'ADMINISTRADOR' }),
    );

    expect(service.actualizarRol).toHaveBeenCalledWith(
      { sub: 5, escuelaId: 3, rol: 'ADMINISTRADOR' },
      9,
      'ADMINISTRADOR',
    );
  });

  it('rejects an invalid role value before calling the service', async () => {
    await request(app.getHttpServer())
      .patch('/usuarios/9/rol')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .send({ rol: 'SUPERADMIN' })
      .expect(400);

    expect(service.actualizarRol).not.toHaveBeenCalled();
  });

  it('requires an administrator to register a user', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ rol: 'DOCENTE', perfilId: 1, password: 'Registro-2026!' })
      .expect(401);

    expect(service.crear).not.toHaveBeenCalled();
  });

  it('rejects a teacher token on the registration endpoint', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', `Bearer ${await token('DOCENTE')}`)
      .send({ rol: 'DOCENTE', perfilId: 1, password: 'Registro-2026!' })
      .expect(403);

    expect(service.crear).not.toHaveBeenCalled();
  });

  it('registers a linked profile using the authenticated school', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .send({ rol: 'DOCENTE', perfilId: 1, password: 'Registro-2026!' })
      .expect(201);

    expect(service.crear).toHaveBeenCalledWith(
      { sub: 5, escuelaId: 3, rol: 'ADMINISTRADOR' },
      { rol: 'DOCENTE', perfilId: 1, password: 'Registro-2026!' },
    );
  });

  it('rejects registering an administrator from the public registration DTO', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .send({
        rol: 'ADMINISTRADOR',
        perfilId: 1,
        password: 'Registro-2026!',
      })
      .expect(400);

    expect(service.crear).not.toHaveBeenCalled();
  });

  it('rejects a registration without profile or with a short password', async () => {
    const auth = `Bearer ${await token('ADMINISTRADOR')}`;

    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', auth)
      .send({ rol: 'DOCENTE', password: 'Registro-2026!' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', auth)
      .send({ rol: 'TUTOR', perfilId: 2, password: 'corta' })
      .expect(400);

    expect(service.crear).not.toHaveBeenCalled();
  });

  it('strips school and email fields and transforms perfilId to a number', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .send({
        rol: 'TUTOR',
        perfilId: '4',
        password: 'Registro-2026!',
        escuelaId: 99,
        email: 'otra@escuela.test',
        nombre: 'Intruso',
      })
      .expect(201);

    expect(service.crear).toHaveBeenCalledWith(
      { sub: 5, escuelaId: 3, rol: 'ADMINISTRADOR' },
      { rol: 'TUTOR', perfilId: 4, password: 'Registro-2026!' },
    );
  });

  it('propagates a profile that does not belong to the authenticated school', async () => {
    service.crear.mockRejectedValueOnce(
      new NotFoundException(
        'No se encontró el perfil en la escuela autenticada.',
      ),
    );

    await request(app.getHttpServer())
      .post('/auth/register')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .send({ rol: 'DOCENTE', perfilId: 99, password: 'Registro-2026!' })
      .expect(404);
  });

  afterAll(async () => {
    await app.close();
  });
});
