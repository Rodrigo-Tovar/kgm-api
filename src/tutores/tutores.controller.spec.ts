import { INestApplication, ValidationPipe } from '@nestjs/common';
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
    obtenerOpcionesCalificacionesVinculado: jest.fn().mockResolvedValue({
      alumno: { id: 12, nombre: 'Ana García López' },
      ciclos: [],
    }),
    obtenerCalificacionesVinculado: jest.fn().mockResolvedValue({
      alumno: { id: 12, matricula: 'KGM-12' },
      materias: [],
    }),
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.usuario.findUnique.mockResolvedValue({ tokenVersion: 0 });
    service.listarAlumnosVinculados.mockResolvedValue([]);
    service.obtenerAlumnoVinculado.mockResolvedValue({ id: 12 });
    service.obtenerOpcionesCalificacionesVinculado.mockResolvedValue({
      alumno: { id: 12, nombre: 'Ana García López' },
      ciclos: [],
    });
    service.obtenerCalificacionesVinculado.mockResolvedValue({
      alumno: { id: 12, matricula: 'KGM-12' },
      materias: [],
    });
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

  it('rechaza roles administrativos en la consulta de calificaciones', async () => {
    await request(app.getHttpServer())
      .get('/tutores/me/alumnos/12/calificaciones/opciones')
      .set('Authorization', `Bearer ${await token('ADMINISTRADOR')}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/tutores/me/alumnos/12/calificaciones?cicloId=2&numeroPeriodo=1')
      .set('Authorization', `Bearer ${await token('DOCENTE')}`)
      .expect(403);

    expect(
      service.obtenerOpcionesCalificacionesVinculado,
    ).not.toHaveBeenCalled();
    expect(service.obtenerCalificacionesVinculado).not.toHaveBeenCalled();
  });

  it('consulta las opciones de calificaciones del alumno vinculado', async () => {
    await request(app.getHttpServer())
      .get('/tutores/me/alumnos/12/calificaciones/opciones')
      .set('Authorization', `Bearer ${await token('TUTOR')}`)
      .expect(200)
      .expect({
        alumno: { id: 12, nombre: 'Ana García López' },
        ciclos: [],
      });

    expect(
      service.obtenerOpcionesCalificacionesVinculado,
    ).toHaveBeenCalledWith({ sub: 5, escuelaId: 3, rol: 'TUTOR' }, 12);
  });

  it('convierte y valida los filtros de calificaciones', async () => {
    await request(app.getHttpServer())
      .get('/tutores/me/alumnos/12/calificaciones')
      .query({ cicloId: '2', numeroPeriodo: '1' })
      .set('Authorization', `Bearer ${await token('TUTOR')}`)
      .expect(200);

    expect(service.obtenerCalificacionesVinculado).toHaveBeenCalledWith(
      { sub: 5, escuelaId: 3, rol: 'TUTOR' },
      12,
      { cicloId: 2, numeroPeriodo: 1 },
    );
  });

  it.each([
    { cicloId: '', numeroPeriodo: '1' },
    { cicloId: '2', numeroPeriodo: '0' },
    { cicloId: '2', numeroPeriodo: '13' },
    { cicloId: '2' },
  ])(
    'rechaza filtros de calificaciones inválidos: %p',
    async (query) => {
      await request(app.getHttpServer())
        .get('/tutores/me/alumnos/12/calificaciones')
        .query(query)
        .set('Authorization', `Bearer ${await token('TUTOR')}`)
        .expect(400);

      expect(service.obtenerCalificacionesVinculado).not.toHaveBeenCalled();
    },
  );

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
