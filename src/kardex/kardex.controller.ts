import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsuarioActual } from '../auth/current-user.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import type { Response } from 'express';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { KardexService } from './kardex.service';
import { ConsultarKardexQueryDto } from './dto/consultar-kardex-query.dto';

@Controller('alumnos')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('TUTOR', 'ADMINISTRADOR', 'DOCENTE')
export class KardexController {
  constructor(private readonly kardexService: KardexService) {}

  @Get(':alumnoId/kardex')
  obtenerKardex(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
    @Query() query: ConsultarKardexQueryDto,
  ) {
    return this.kardexService.obtenerKardex(usuario, alumnoId, query);
  }

  @Get(':alumnoId/kardex/boleta')
  async descargarBoleta(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('alumnoId', ParseIntPipe) alumnoId: number,
    @Query() query: ConsultarKardexQueryDto,
    @Res() response: Response,
  ) {
    const documento = await this.kardexService.generarDocumento(usuario, alumnoId, query);
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${documento.nombre}"`,
    });
    response.send(documento.contenido);
  }
}
