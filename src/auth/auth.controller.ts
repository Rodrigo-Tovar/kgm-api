import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  CONFIGURACION_AUTH,
  RUTA_COOKIE_REFRESH,
  type ConfiguracionAuth,
  type SameSiteCookie,
} from './auth.config';
import { AuthService } from './auth.service';
import { BootstrapAdminDto } from './dto/bootstrap-admin.dto';
import { LoginDto } from './dto/login.dto';

type OpcionesCookie = {
  httpOnly: boolean;
  secure: boolean;
  sameSite: SameSiteCookie;
  domain?: string;
  path: string;
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(CONFIGURACION_AUTH)
    private readonly auth: ConfiguracionAuth,
  ) {}

  @Post('login')
  async iniciarSesion(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-kgm-portal') portal?: string,
  ) {
    const cookieNombre = this.obtenerNombreCookieRefresh(portal);
    const sesion = await this.authService.iniciarSesion(dto);
    this.establecerCookieRefresh(res, cookieNombre, sesion.refreshToken);
    return {
      accessToken: sesion.accessToken,
      tokenType: sesion.tokenType,
      expiresIn: sesion.expiresIn,
      usuario: sesion.usuario,
    };
  }

  @Post('refresh')
  @HttpCode(200)
  async refrescarSesion(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-kgm-portal') portal?: string,
  ) {
    const cookieNombre = this.obtenerNombreCookieRefresh(portal);
    try {
      return await this.authService.refrescarSesion(
        this.leerRefresh(req, cookieNombre),
      );
    } catch (error) {
      this.limpiarCookieRefresh(res, cookieNombre);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async cerrarSesion(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-kgm-portal') portal?: string,
  ): Promise<void> {
    const cookieNombre = this.obtenerNombreCookieRefresh(portal);
    try {
      await this.authService.cerrarSesion(
        this.leerRefresh(req, cookieNombre),
      );
    } finally {
      this.limpiarCookieRefresh(res, cookieNombre);
    }
  }

  @Post('bootstrap-admin')
  bootstrapAdmin(
    @Body() dto: BootstrapAdminDto,
    @Headers('x-admin-bootstrap-secret') secret?: string,
  ) {
    return this.authService.crearAdministradorInicial(dto, secret);
  }

  private obtenerNombreCookieRefresh(portal?: string): string {
    if (portal === undefined) return this.auth.cookieNombre;
    if (portal === 'admin' || portal === 'tutores') {
      return `${this.auth.cookieNombre}_${portal}`;
    }
    throw new BadRequestException(
      'x-kgm-portal debe ser "admin" o "tutores".',
    );
  }

  private leerRefresh(
    req: Request,
    cookieNombre: string,
  ): string | undefined {
    const valor = req.cookies?.[cookieNombre];
    return typeof valor === 'string' && valor.length > 0 ? valor : undefined;
  }

  private establecerCookieRefresh(
    res: Response,
    cookieNombre: string,
    token: string,
  ): void {
    res.cookie(cookieNombre, token, {
      ...this.opcionesCookieBase(),
      maxAge: this.auth.refreshTtlSegundos * 1000,
    });
  }

  private limpiarCookieRefresh(
    res: Response,
    cookieNombre: string,
  ): void {
    res.clearCookie(cookieNombre, this.opcionesCookieBase());
  }

  private opcionesCookieBase(): OpcionesCookie {
    return {
      httpOnly: true,
      secure: this.auth.cookieSegura,
      sameSite: this.auth.cookieSameSite,
      domain: this.auth.cookieDominio,
      path: RUTA_COOKIE_REFRESH,
    };
  }
}
