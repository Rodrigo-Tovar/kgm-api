import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EscuelaScopeGuard } from '../auth/escuela-scope.guard';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CrearDocumentoDto } from './dto/crear-documento.dto';
import { DocumentosService } from './documentos.service';
import { opcionesDocumento, validarFirmaDocumento } from './documentos.storage';
import { DocumentoMulterFilter } from './documentos.filter';

@Controller('documentos')
@UseGuards(JwtAuthGuard, RolesGuard, EscuelaScopeGuard)
@Roles('ADMINISTRADOR')
export class DocumentosController {
  constructor(private readonly documentosService: DocumentosService) {}

  @Get()
  listar(@Query('alumnoId', ParseIntPipe) alumnoId: number, @Query('escuelaId', ParseIntPipe) escuelaId: number) {
    return this.documentosService.listarPorAlumno(alumnoId, escuelaId);
  }

  @Post()
  @UseFilters(DocumentoMulterFilter)
  @UseInterceptors(FileInterceptor('archivo', opcionesDocumento))
  async crear(
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body() dto: CrearDocumentoDto,
    @Query('escuelaId', ParseIntPipe) escuelaId: number,
  ) {
    if (!archivo) throw new BadRequestException('Debe adjuntar un archivo.');
    validarFirmaDocumento(archivo);
    return this.documentosService.crear(dto, escuelaId, archivo);
  }

  @Get(':id/contenido')
  async contenido(@Param('id', ParseIntPipe) id: number, @Query('escuelaId', ParseIntPipe) escuelaId: number, @Res() response: Response) {
    const documento = await this.documentosService.obtenerContenido(id, escuelaId);
    response.set({ 'Content-Type': documento.mimeType, 'Content-Disposition': `inline; filename="${documento.nombreArchivo}"` });
    response.send(documento.contenido);
  }

  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number, @Query('escuelaId', ParseIntPipe) escuelaId: number) {
    await this.documentosService.eliminar(id, escuelaId);
    return { eliminado: true };
  }
}
