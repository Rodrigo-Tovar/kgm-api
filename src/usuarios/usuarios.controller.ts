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
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CrearUsuarioDto, OpcionesUsuarioDto } from './dto/crear-usuario.dto';
import { ActualizarRolUsuarioDto } from './dto/actualizar-rol-usuario.dto';
import { ActualizarEstadoUsuarioDto } from './dto/actualizar-estado-usuario.dto';
import { ListarUsuariosQueryDto } from './dto/listar-usuarios-query.dto';
import { opcionesFotoAdministrador } from './usuarios.storage';
import { UsuariosService } from './usuarios.service';

@Controller('usuarios')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMINISTRADOR')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() query: ListarUsuariosQueryDto,
  ) {
    return this.usuariosService.listarUsuarios(usuario, query);
  }

  @Get('roles')
  listarRoles() {
    return this.usuariosService.listarRoles();
  }

  @Patch(':id/rol')
  actualizarRol(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarRolUsuarioDto,
  ) {
    return this.usuariosService.actualizarRol(usuario, id, dto.rol);
  }

  @Patch(':id/estado')
  actualizarEstado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarEstadoUsuarioDto,
  ) {
    return this.usuariosService.actualizarEstado(usuario, id, dto.activo);
  }

  @Get('opciones')
  opciones(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() query: OpcionesUsuarioDto,
  ) {
    return this.usuariosService.listarOpciones(usuario.escuelaId, query.rol);
  }

  @Post()
  @UseInterceptors(FileInterceptor('foto', opcionesFotoAdministrador))
  crear(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: CrearUsuarioDto,
    @UploadedFile() foto?: Express.Multer.File,
  ) {
    return this.usuariosService.crear(usuario, dto, foto);
  }
}
