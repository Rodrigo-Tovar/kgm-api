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
import { AsignacionesQueryDto } from './dto/asignaciones-query.dto';
import { CrearAsignacionAlumnoDto } from './dto/crear-asignacion-alumno.dto';
import { AlumnosService } from './alumnos.service';

@Controller('alumnos/asignaciones')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR')
export class AsignacionesController {
  constructor(private readonly alumnosService: AlumnosService) {}

  @Get()
  listar(@Query() query: AsignacionesQueryDto) {
    return this.alumnosService.listarAsignaciones(query.escuelaId);
  }

  @Get('opciones')
  obtenerOpciones(@Query() query: AsignacionesQueryDto) {
    return this.alumnosService.obtenerOpcionesAsignacion(query.escuelaId);
  }

  @Post(':alumnoId')
  crear(
    @Query() query: AsignacionesQueryDto,
    @Body() dto: CrearAsignacionAlumnoDto,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
  ) {
    return this.alumnosService.crearAsignacion(
      alumnoId,
      query.escuelaId,
      dto,
    );
  }
}
