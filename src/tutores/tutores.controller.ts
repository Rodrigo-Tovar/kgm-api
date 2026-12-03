import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { ConsultarCalificacionesTutorQueryDto } from './dto/consultar-calificaciones-tutor.dto';
import { CrearTutorDto } from './dto/crear-tutor.dto';
import { AsociarTutorAlumnoDto } from './dto/asociar-tutor-alumno.dto';
import { TutoresService } from './tutores.service';

@Controller('tutores')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR')
export class TutoresController {
  constructor(private readonly tutoresService: TutoresService) {}

  @Get('me/alumnos')
  @Roles('TUTOR')
  listarAlumnosVinculados(@UsuarioActual() usuario: UsuarioAutenticado) {
    return this.tutoresService.listarAlumnosVinculados(usuario);
  }

  @Get('me/alumnos/:alumnoId/calificaciones/opciones')
  @Roles('TUTOR')
  obtenerOpcionesCalificacionesVinculado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
  ) {
    return this.tutoresService.obtenerOpcionesCalificacionesVinculado(
      usuario,
      alumnoId,
    );
  }

  @Get('me/alumnos/:alumnoId/calificaciones')
  @Roles('TUTOR')
  obtenerCalificacionesVinculado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
    @Query() query: ConsultarCalificacionesTutorQueryDto,
  ) {
    return this.tutoresService.obtenerCalificacionesVinculado(
      usuario,
      alumnoId,
      query,
    );
  }

  @Get('me/alumnos/:alumnoId/reportes')
  @Roles('TUTOR')
  obtenerReportesVinculado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
  ) {
    return this.tutoresService.obtenerReportesVinculado(
      usuario,
      alumnoId,
    );
  }

  @Get('me/alumnos/:alumnoId')
  @Roles('TUTOR')
  obtenerAlumnoVinculado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
  ) {
    return this.tutoresService.obtenerAlumnoVinculado(usuario, alumnoId);
  }

  @Get()
  listar(
    @Query('escuelaId', ParseIntPipe) escuelaId: number,
    @Query('search') search?: string,
  ) {
    return this.tutoresService.listar(escuelaId, search);
  }

  @Get(':id')
  obtenerPorId(
    @Param('id', ParseIntPipe) id: number,
    @Query('escuelaId', ParseIntPipe) escuelaId: number,
  ) {
    return this.tutoresService.obtenerPorId(id, escuelaId);
  }

  @Post()
  crear(@Body() dto: CrearTutorDto) {
    return this.tutoresService.crear(dto);
  }

  @Post(':id/alumnos')
  asociarAlumno(
    @Param('id', ParseIntPipe) tutorId: number,
    @Body() dto: AsociarTutorAlumnoDto,
    @Query('escuelaId', ParseIntPipe) escuelaId: number,
  ) {
    return this.tutoresService.asociarAlumno(tutorId, dto, escuelaId);
  }
}
