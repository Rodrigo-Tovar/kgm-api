import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AlumnosController } from './alumnos.controller';
import { AlumnosService } from './alumnos.service';

describe('AlumnosController RBAC y pertenencia de recursos', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;

  const prisma = {
    usuario: {
      findUnique: jest.fn(),
    },
  };

  const service = {
    listar: jest.fn().mockResolvedValue([]),
    crear: jest.fn(),
    obtenerPorId: jest.fn().mockResolvedValue({ id: 12, escuelaId: 3 }),
    actualizar: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'unit-test-secret-with-at-least-32-bytes',
        }),
      ],
      controllers: [AlumnosController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        EscuelaScopeGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: AlumnosService, useValue: service },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 0 });
    service.listar.mockResolvedValue([]);
    service.obtenerPorId.mockResolvedValue({ id: 12, escuelaId: 3 });
  });

  afterAll(async () => {
    await app.close();
  });

  async function token(rol: 'ADMINISTRADOR' | 'DOCENTE' | 'TUTOR') {
    return jwtService.signAsync({
      sub: 5,
      escuelaId: 3,
      rol,
      tokenVersion: 0,
    });
  }

  it('responde 401 cuando no existe una sesion autenticada', async () => {
    await request(app.getHttpServer()).get('/alumnos?escuelaId=3').expect(401);
    expect(service.listar).not.toHaveBeenCalled();
  });

  it.each(['DOCENTE', 'TUTOR'] as const)(
    'responde 403 cuando %s intenta usar un endpoint administrativo',
    async (rol) => {
      await request(app.getHttpServer())
        .get('/alumnos?escuelaId=3')
        .set('Authorization', `Bearer ${await token(rol)}`)
        .expect(403);

      expect(service.listar).not.toHaveBeenCalled();
    },
  );

  it('permite al administrador consultar recursos de su propia escuela', async () => {
    await request(app.getHttpServer())
      .get('/alumnos?escuelaId=3')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(200)
      .expect([]);

    expect(service.listar).toHaveBeenCalledWith(3);
  });

  it('responde 403 si el administrador intenta consultar otra escuela', async () => {
    await request(app.getHttpServer())
      .get('/alumnos?escuelaId=99')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(403);

    expect(service.listar).not.toHaveBeenCalled();
  });

  it('usa la escuela del token al consultar un alumno por id', async () => {
    await request(app.getHttpServer())
      .get('/alumnos/12')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(200);

    expect(service.obtenerPorId).toHaveBeenCalledWith(12, 3);
  });
});
