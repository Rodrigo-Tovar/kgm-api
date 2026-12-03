import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ActualizarCalificacionesDto } from './dto/actualizar-calificaciones.dto';
import { ActualizarEstadoPeriodoDto } from './dto/actualizar-estado-periodo.dto';
import { CalificacionesService } from './calificaciones.service';

@Controller('calificaciones')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR', 'DOCENTE')
export class CalificacionesController {
  constructor(private readonly calificacionesService: CalificacionesService) {}

  @Get('opciones')
  obtenerOpciones(@UsuarioActual() usuario: UsuarioAutenticado) {
    return this.calificacionesService.obtenerOpciones(usuario);
  }

  @Get('asignaciones/:asignacionId/periodos/:periodoId')
  obtenerCalificaciones(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('asignacionId', ParseIntPipe) asignacionId: number,
    @Param('periodoId', ParseIntPipe) periodoId: number,
  ) {
    return this.calificacionesService.obtenerCalificaciones(
      usuario,
      asignacionId,
      periodoId,
    );
  }

  @Get('asignaciones/:asignacionId/periodos/:periodoId/historial')
  obtenerHistorial(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('asignacionId', ParseIntPipe) asignacionId: number,
    @Param('periodoId', ParseIntPipe) periodoId: number,
  ) {
    return this.calificacionesService.obtenerHistorial(
      usuario,
      asignacionId,
      periodoId,
    );
  }

  @Patch('asignaciones/:asignacionId/periodos/:periodoId/estado')
  actualizarEstadoPeriodo(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('asignacionId', ParseIntPipe) asignacionId: number,
    @Param('periodoId', ParseIntPipe) periodoId: number,
    @Body() dto: ActualizarEstadoPeriodoDto,
  ) {
    return this.calificacionesService.actualizarEstadoPeriodo(
      usuario,
      asignacionId,
      periodoId,
      dto.abierto,
    );
  }

  @Put('asignaciones/:asignacionId/periodos/:periodoId')
  actualizarCalificaciones(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('asignacionId', ParseIntPipe) asignacionId: number,
    @Param('periodoId', ParseIntPipe) periodoId: number,
    @Body() dto: ActualizarCalificacionesDto,
  ) {
    return this.calificacionesService.actualizarCalificaciones(
      usuario,
      asignacionId,
      periodoId,
      dto.calificaciones,
    );
  }
}
