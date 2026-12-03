import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import type {
  KardexCicloDto,
  KardexMateriaDto,
  KardexResponseDto,
} from './dto/kardex-response.dto';
import type { ConsultarKardexQueryDto } from './dto/consultar-kardex-query.dto';

type MateriaAcumulada = KardexMateriaDto & { valores: number[] };
type CicloAcumulado = Omit<KardexCicloDto, 'materias'> & {
  materias: MateriaAcumulada[];
  valores: number[];
};

@Injectable()
export class KardexService {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerKardex(
    usuario: UsuarioAutenticado,
    alumnoId: number,
    query: ConsultarKardexQueryDto = {},
  ): Promise<KardexResponseDto> {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, escuelaId: usuario.escuelaId },
      select: {
        id: true,
        matricula: true,
        nombre: true,
        apellidoPaterno: true,
        apellidoMaterno: true,
        alumnogrupo: {
          where: { escuelaId: usuario.escuelaId, ciclo: { escuelaId: usuario.escuelaId } },
          orderBy: { ciclo: { fechaInicio: 'desc' } },
          select: {
            activo: true,
            grupoId: true,
            grupo: { select: { nombre: true, grado: { select: { nombre: true } } } },
            ciclo: { select: { id: true, nombre: true, fechaInicio: true, fechaFin: true, estado: true } },
          },
        },
        alumnotutor:
          usuario.rol === 'TUTOR'
            ? {
                where: {
                  escuelaId: usuario.escuelaId,
                  tutor: {
                    usuarioId: usuario.sub,
                    escuelaId: usuario.escuelaId,
                  },
                },
                select: { id: true },
              }

            : { select: { id: true } },
        calificacion: {
          where: {
            escuelaId: usuario.escuelaId,
            asignacionAcademica: {
              escuelaId: usuario.escuelaId,
              ciclo: { escuelaId: usuario.escuelaId },
              materia: { escuelaId: usuario.escuelaId },
            },
          },
          select: {
            periodo: true,
            valor: true,
            asignacionAcademica: {
              select: {
                ciclo: {
                  select: {
                    id: true,
                    nombre: true,
                    fechaInicio: true,
                    fechaFin: true,
                    estado: true,
                  },
                },
                materia: {
                  select: { id: true, clave: true, nombre: true },
                },
              },
            },
          },
        },
      },
    });

    if (!alumno) {
      throw new NotFoundException(`Alumno con id ${alumnoId} no encontrado`);
    }

    await this.verificarAccesoAlumno(usuario, alumno);

    const ciclos = new Map<number, CicloAcumulado>();

    for (const inscripcion of alumno.alumnogrupo) {
      ciclos.set(inscripcion.ciclo.id, {
        id: inscripcion.ciclo.id,
        nombre: inscripcion.ciclo.nombre ?? this.nombreCiclo(inscripcion.ciclo),
        fechaInicio: inscripcion.ciclo.fechaInicio.toISOString(),
        fechaFin: inscripcion.ciclo.fechaFin.toISOString(),
        materias: [],
        promedioGeneral: 0,
        valores: [],
        estado: inscripcion.activo || inscripcion.ciclo.estado === 'Activo' ? 'EN_CURSO' : 'CONCLUIDO',
        grado: inscripcion.grupo.grado.nombre,
        grupo: inscripcion.grupo.nombre,
      } as CicloAcumulado);
    }

    for (const calificacion of alumno.calificacion) {
      const ciclo = calificacion.asignacionAcademica.ciclo;
      const materia = calificacion.asignacionAcademica.materia;
      const valor = Number(calificacion.valor);
      let cicloActual = ciclos.get(ciclo.id);

      if (!cicloActual) {
        cicloActual = {
          id: ciclo.id,
          nombre: ciclo.nombre ?? this.nombreCiclo(ciclo),
          fechaInicio: ciclo.fechaInicio.toISOString(),
          fechaFin: ciclo.fechaFin.toISOString(),
          materias: [],
           promedioGeneral: 0,
          valores: [],
           estado: ciclo.estado === 'Activo' ? 'EN_CURSO' : 'CONCLUIDO',
           grado: null,
           grupo: null,
        };
        ciclos.set(ciclo.id, cicloActual);
      }

      let materiaActual = cicloActual.materias.find(
        (item) => item.id === materia.id,
      );
      if (!materiaActual) {
        materiaActual = {
          id: materia.id,
          clave: materia.clave,
          nombre: materia.nombre,
          calificaciones: [],
          promedio: 0,
          valores: [],
        };
        cicloActual.materias.push(materiaActual);
      }

      materiaActual.calificaciones.push({
        periodo: calificacion.periodo,
        valor,
      });
      materiaActual.valores.push(valor);
      cicloActual.valores.push(valor);
    }

    const ciclosResultantes = [...ciclos.values()]
      .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio))
      .map((ciclo) => ({
        id: ciclo.id,
        nombre: ciclo.nombre,
        fechaInicio: ciclo.fechaInicio,
        fechaFin: ciclo.fechaFin,
        materias: ciclo.materias
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
          .map((materia) => ({
            id: materia.id,
            clave: materia.clave,
            nombre: materia.nombre,
            calificaciones: materia.calificaciones.sort((a, b) =>
              a.periodo.localeCompare(b.periodo, 'es', { numeric: true }),
            ),
            promedio: this.promedio(materia.valores),
          })),
        promedioGeneral: this.promedio(ciclo.valores),
        estado: ciclo.estado,
        grado: ciclo.grado,
        grupo: ciclo.grupo,
      }))
      .filter((ciclo) =>
        query.cicloId === undefined || ciclo.id === query.cicloId,
      )
      .filter((ciclo) =>
        query.estado === undefined || query.estado === 'TODOS' ||
        (query.estado === 'EN_CURSO' && ciclo.estado === 'EN_CURSO') ||
        (query.estado === 'APROBADO' && ciclo.estado === 'CONCLUIDO' && ciclo.promedioGeneral >= 6),
      );

    return {
      alumno: {
        id: alumno.id,
        nombre: [alumno.nombre, alumno.apellidoPaterno, alumno.apellidoMaterno]
          .filter(Boolean)
          .join(' '),
        matricula: alumno.matricula,
        grupo: alumno.alumnogrupo[0]?.grupo.nombre ?? null,
      },
      ciclos: ciclosResultantes,
      resumen: {
        totalCiclos: ciclosResultantes.length,
        ciclosConcluidos: ciclosResultantes.filter((ciclo) => ciclo.estado === 'CONCLUIDO').length,
        ciclosEnCurso: ciclosResultantes.filter((ciclo) => ciclo.estado === 'EN_CURSO').length,
      },
    };
  }

  async generarDocumento(
    usuario: UsuarioAutenticado,
    alumnoId: number,
    query: ConsultarKardexQueryDto = {},
  ): Promise<{ nombre: string; contenido: Buffer }> {
    const kardex = await this.obtenerKardex(usuario, alumnoId, query);
    const lineas = [
      'KGM - Historial academico',
      `Alumno: ${kardex.alumno.nombre}`,
      `Matricula: ${kardex.alumno.matricula}`,
      ...kardex.ciclos.flatMap((ciclo) => [
        `${ciclo.nombre} - ${ciclo.estado} - Promedio: ${ciclo.promedioGeneral}`,
        ...ciclo.materias.map((materia) => `${materia.nombre}: ${materia.promedio}`),
      ]),
    ];
    const texto = lineas.map((linea) => `(${this.escaparPdf(linea)}) Tj 0 -16 Td`).join('\n');
    const contenido = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${texto.length + 36}>>stream\nBT /F1 10 Tf 40 750 Td\n${texto}\nET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`;
    return { nombre: `historial-${kardex.alumno.matricula}.pdf`, contenido: Buffer.from(contenido, 'latin1') };
  }

  private async verificarAccesoAlumno(
    usuario: UsuarioAutenticado,
    alumno: { alumnotutor: { id: number }[]; alumnogrupo: { grupoId: number }[] },
  ) {
    if (usuario.rol === 'ADMINISTRADOR') return;
    if (usuario.rol === 'TUTOR' && alumno.alumnotutor.length > 0) return;
    if (usuario.rol !== 'DOCENTE') {
      throw new ForbiddenException('No tienes permiso para consultar el kardex de este alumno.');
    }
    const docente = await this.prisma.docente.findFirst({
      where: { usuarioId: usuario.sub, escuelaId: usuario.escuelaId },
      select: { id: true },
    });
    const asignacion = docente && alumno.alumnogrupo.length > 0
      ? await this.prisma.asignacionAcademica.findFirst({
          where: {
            docenteId: docente.id,
            escuelaId: usuario.escuelaId,
            grupoId: { in: alumno.alumnogrupo.map(({ grupoId }) => grupoId) },
            activo: true,
          },
          select: { id: true },
        })
      : null;
    if (!asignacion) throw new ForbiddenException('No tienes permiso para consultar el kardex de este alumno.');
  }

  private promedio(valores: number[]) {
    if (valores.length === 0) return 0;
    return Number(
      (
        valores.reduce((total, valor) => total + valor, 0) / valores.length
      ).toFixed(2),
    );
  }

  private nombreCiclo(ciclo: { fechaInicio: Date; fechaFin: Date }) {
    return `${ciclo.fechaInicio.getUTCFullYear()}-${ciclo.fechaFin.getUTCFullYear()}`;
  }

  private escaparPdf(valor: string) {
    return valor.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }
}
