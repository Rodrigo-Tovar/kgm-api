import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
import { AlumnosService } from './alumnos.service';
import { ActualizarAlumnoDto } from './dto/actualizar-alumno.dto';
import { CrearAlumnoDto } from './dto/crear-alumno.dto';

@Controller('alumnos')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR')
export class AlumnosController {
  constructor(private readonly alumnosService: AlumnosService) {}

  @Get()
  listar(@Query('escuelaId', ParseIntPipe) escuelaId: number) {
    return this.alumnosService.listar(escuelaId);
  }
  @Post()
  crear(@Body() dto: CrearAlumnoDto) {
    return this.alumnosService.crear(dto);
  }
  @Get(':id')
  obtenerPorId(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.alumnosService.obtenerPorId(id, usuario.escuelaId);
  }

  @Patch(':id')
  actualizar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarAlumnoDto,
  ) {
    return this.alumnosService.actualizar(id, dto, usuario.escuelaId);
  }
}
