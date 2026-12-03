import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { TutoresController } from './tutores.controller';
import { TutoresService } from './tutores.service';

describe('TutoresController autorización de hijos vinculados', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  const prisma = {
    usuario: { findUnique: jest.fn() },
  };
  const service = {
    listarAlumnosVinculados: jest.fn().mockResolvedValue([]),
    obtenerAlumnoVinculado: jest.fn().mockResolvedValue({ id: 12 }),
    listar: jest.fn().mockResolvedValue([]),
    obtenerPorId: jest.fn(),
    crear: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'unit-test-secret-with-at-least-32-bytes',
        }),
      ],
      controllers: [TutoresController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        EscuelaScopeGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: TutoresService, useValue: service },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 0 });
    service.listarAlumnosVinculados.mockResolvedValue([]);
    service.obtenerAlumnoVinculado.mockResolvedValue({ id: 12 });
    service.listar.mockResolvedValue([]);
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

  it('rechaza solicitudes anónimas', async () => {
    await request(app.getHttpServer()).get('/tutores/me/alumnos').expect(401);
    expect(service.listarAlumnosVinculados).not.toHaveBeenCalled();
  });

  it.each(['ADMINISTRADOR', 'DOCENTE'] as const)(
    'rechaza el rol %s en el endpoint de autoservicio',
    async (rol) => {
      await request(app.getHttpServer())
        .get('/tutores/me/alumnos')
        .set('Authorization', `Bearer ${await token(rol)}`)
        .expect(403);

      expect(service.listarAlumnosVinculados).not.toHaveBeenCalled();
    },
  );

  it('deriva la identidad del tutor desde el token', async () => {
    await request(app.getHttpServer())
      .get('/tutores/me/alumnos')
      .set('Authorization', `Bearer ${await token('TUTOR')}`)
      .expect(200)
      .expect([]);

    expect(service.listarAlumnosVinculados).toHaveBeenCalledWith({
      sub: 5,
      escuelaId: 3,
      rol: 'TUTOR',
    });
  });

  it('pasa el identificador de estudiante y la identidad autenticada al servicio', async () => {
    await request(app.getHttpServer())
      .get('/tutores/me/alumnos/12')
      .set('Authorization', `Bearer ${await token('TUTOR')}`)
      .expect(200)
      .expect({ id: 12 });

    expect(service.obtenerAlumnoVinculado).toHaveBeenCalledWith(
      { sub: 5, escuelaId: 3, rol: 'TUTOR' },
      12,
    );
  });

  it('mantiene los endpoints administrativos limitados a administradores', async () => {
    await request(app.getHttpServer())
      .get('/tutores?escuelaId=3')
      .set('Authorization', `Bearer ${await token('TUTOR')}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/tutores?escuelaId=3')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(200)
      .expect([]);
  });
});
