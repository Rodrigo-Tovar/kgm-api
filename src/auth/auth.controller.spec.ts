import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { CONFIGURACION_AUTH, type ConfiguracionAuth } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let app: INestApplication<App>;
  const service = {
    iniciarSesion: jest.fn(),
    refrescarSesion: jest.fn(),
    cerrarSesion: jest.fn(),
    crearAdministradorInicial: jest.fn(),
  };
  const configuracion: ConfiguracionAuth = {
    accessSecret: 'a'.repeat(32),
    refreshSecret: 'b'.repeat(32),
    accessTtlSegundos: 900,
    refreshTtlSegundos: 604800,
    cookieNombre: 'kgm_refresh',
    cookieSegura: false,
    cookieSameSite: 'lax',
  };
  const usuario = {
    id: 7,
    escuelaId: 3,
    email: 'persona@kgm.test',
    rol: 'ADMINISTRADOR',
    nombre: 'Ana Administradora',
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: service },
        { provide: CONFIGURACION_AUTH, useValue: configuracion },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects a login request with an invalid email', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'no-es-un-correo', password: 'SchoolAccess-2026!' })
      .expect(400);

    expect(service.iniciarSesion).not.toHaveBeenCalled();
  });

  it('rejects a login request with an empty password', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'persona@kgm.test', password: '' })
      .expect(400);

    expect(service.iniciarSesion).not.toHaveBeenCalled();
  });

  it('sets the refresh cookie and hides the refresh token from the login body', async () => {
    service.iniciarSesion.mockResolvedValue({
      accessToken: 'token-firmado',
      refreshToken: 'refresh-firmado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario,
    });

    const respuesta = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'persona@kgm.test', password: 'SchoolAccess-2026!' })
      .expect(201);

    const cookies = respuesta.headers['set-cookie'] as unknown as string[];
    const cookie = cookies.join('; ');
    expect(cookie).toContain('kgm_refresh=refresh-firmado');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/auth');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Max-Age=604800');
    expect(respuesta.body).toEqual({
      accessToken: 'token-firmado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario,
    });
    expect(respuesta.body).not.toHaveProperty('refreshToken');
    expect(service.iniciarSesion).toHaveBeenCalledWith({
      email: 'persona@kgm.test',
      password: 'SchoolAccess-2026!',
    });
  });

  it('uses separate refresh cookies for admin and tutors portals', async () => {
    service.iniciarSesion.mockResolvedValue({
      accessToken: 'token-firmado',
      refreshToken: 'refresh-firmado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario,
    });

    const adminResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .set('x-kgm-portal', 'admin')
      .send({ email: 'persona@kgm.test', password: 'SchoolAccess-2026!' })
      .expect(201);
    const tutorsResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .set('x-kgm-portal', 'tutores')
      .send({ email: 'persona@kgm.test', password: 'SchoolAccess-2026!' })
      .expect(201);

    const adminCookie = (
      adminResponse.headers['set-cookie'] as unknown as string[]
    ).join('; ');
    const tutorsCookie = (
      tutorsResponse.headers['set-cookie'] as unknown as string[]
    ).join('; ');
    expect(adminCookie).toContain('kgm_refresh_admin=refresh-firmado');
    expect(tutorsCookie).toContain('kgm_refresh_tutores=refresh-firmado');
    expect(adminCookie).not.toContain('kgm_refresh_tutores=');
    expect(tutorsCookie).not.toContain('kgm_refresh_admin=');
  });

  it('returns a new access token from the refresh cookie', async () => {
    service.refrescarSesion.mockResolvedValue({
      accessToken: 'access-renovado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario,
    });

    const respuesta = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', 'kgm_refresh=refresh-firmado')
      .expect(200);

    expect(service.refrescarSesion).toHaveBeenCalledWith('refresh-firmado');
    expect(respuesta.body).toEqual({
      accessToken: 'access-renovado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario,
    });
    expect(respuesta.headers['set-cookie']).toBeUndefined();
  });

  it('refreshes only the cookie selected by the portal header', async () => {
    service.refrescarSesion.mockResolvedValue({
      accessToken: 'access-renovado',
      tokenType: 'Bearer',
      expiresIn: 900,
      usuario,
    });

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('x-kgm-portal', 'tutores')
      .set(
        'Cookie',
        'kgm_refresh_admin=refresh-admin; kgm_refresh_tutores=refresh-tutor',
      )
      .expect(200);

    expect(service.refrescarSesion).toHaveBeenCalledWith('refresh-tutor');
  });

  it('clears the refresh cookie when the refresh token is invalid', async () => {
    service.refrescarSesion.mockRejectedValue(
      new UnauthorizedException('La sesión no es válida o expiró.'),
    );

    const respuesta = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', 'kgm_refresh=refresh-invalido')
      .expect(401);

    const cookies = respuesta.headers['set-cookie'] as unknown as string[];
    expect(cookies.join('; ')).toContain('kgm_refresh=;');
    expect(service.refrescarSesion).toHaveBeenCalledWith('refresh-invalido');
  });

  it('revokes the session and clears the cookie on logout', async () => {
    service.cerrarSesion.mockResolvedValue(undefined);

    const respuesta = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', 'kgm_refresh=refresh-firmado')
      .expect(204);

    expect(service.cerrarSesion).toHaveBeenCalledWith('refresh-firmado');
    const cookies = respuesta.headers['set-cookie'] as unknown as string[];
    expect(cookies.join('; ')).toContain('kgm_refresh=;');
  });

  it('clears only the selected portal cookie on logout', async () => {
    service.cerrarSesion.mockResolvedValue(undefined);

    const respuesta = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('x-kgm-portal', 'tutores')
      .set(
        'Cookie',
        'kgm_refresh_admin=refresh-admin; kgm_refresh_tutores=refresh-tutor',
      )
      .expect(204);

    expect(service.cerrarSesion).toHaveBeenCalledWith('refresh-tutor');
    const cookies = respuesta.headers['set-cookie'] as unknown as string[];
    expect(cookies.join('; ')).toContain('kgm_refresh_tutores=;');
    expect(cookies.join('; ')).not.toContain('kgm_refresh_admin=;');
  });

  it('passes the bootstrap secret header to the service and propagates its error', async () => {
    service.crearAdministradorInicial.mockRejectedValue(
      new UnauthorizedException('El secreto de bootstrap no es válido.'),
    );

    await request(app.getHttpServer())
      .post('/auth/bootstrap-admin')
      .send({
        escuelaId: 1,
        nombre: 'Ana Administradora',
        email: 'admin@kgm.test',
        password: 'SchoolAccess-2026!',
      })
      .expect(401);

    expect(service.crearAdministradorInicial).toHaveBeenCalledWith(
      expect.objectContaining({ escuelaId: 1, email: 'admin@kgm.test' }),
      undefined,
    );
  });
});
