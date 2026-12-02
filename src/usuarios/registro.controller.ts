import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { RegistrarUsuarioDto } from './dto/registrar-usuario.dto';
import { UsuariosService } from './usuarios.service';

@Controller('auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMINISTRADOR')
export class RegistroController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post('register')
  registrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: RegistrarUsuarioDto,
  ) {
    return this.usuariosService.crear(usuario, dto);
  }
}
