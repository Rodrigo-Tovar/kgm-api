import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { FileInterceptor } from '@nestjs/platform-express';
import { ActualizarDocenteDto } from './dto/actualizar-docente.dto';
import { CrearDocenteDto } from './dto/crear-docente.dto';
import { DocentesService } from './docentes.service';
import { opcionesFotoDocente } from './docentes.storage';

@Controller('docentes')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR')
export class DocentesController {
  constructor(private readonly docentesService: DocentesService) {}

  @Get()
  listar(@Query('escuelaId', ParseIntPipe) escuelaId: number) {
    return this.docentesService.listar(escuelaId);
  }

  @Get(':id')
  obtenerPorId(
    @Param('id', ParseIntPipe) id: number,
    @Query('escuelaId', ParseIntPipe) escuelaId: number,
  ) {
    return this.docentesService.obtenerPorId(id, escuelaId);
  }

  @Post()
  @UseInterceptors(FileInterceptor('foto', opcionesFotoDocente))
  crear(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: CrearDocenteDto,
    @UploadedFile() foto?: Express.Multer.File,
  ) {
    if (dto.escuelaId !== usuario.escuelaId) {
      throw new ForbiddenException(
        'No tienes permiso para crear recursos en otra escuela.',
      );
    }
    return this.docentesService.crear(dto, foto);
  }

  @Patch(':id')
  @UseInterceptors(FileInterceptor('foto', opcionesFotoDocente))
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Query('escuelaId', ParseIntPipe) escuelaId: number,
    @Body() dto: ActualizarDocenteDto,
    @UploadedFile() foto?: Express.Multer.File,
  ) {
    return this.docentesService.actualizar(id, escuelaId, dto, foto);
  }
}
