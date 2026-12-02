import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ReporteCalificacionesQueryDto } from './dto/reporte-calificaciones-query.dto';
import { ReportesService } from './reportes.service';

@Controller('reportes')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR')
export class ReportesController {
  constructor(private readonly reportesService: ReportesService) {}

  @Get('calificaciones/opciones')
  obtenerOpciones(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query('escuelaId') _escuelaId?: string,
  ) {
    return this.reportesService.obtenerOpciones(usuario.escuelaId);
  }

  @Get('calificaciones')
  generarReporte(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() query: ReporteCalificacionesQueryDto,
  ) {
    return this.reportesService.generarReporte({
      ...query,
      escuelaId: usuario.escuelaId,
    });
  }
}
