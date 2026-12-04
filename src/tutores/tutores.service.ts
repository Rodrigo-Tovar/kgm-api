import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CrearTutorDto } from './dto/crear-tutor.dto';
import { AsociarTutorAlumnoDto } from './dto/asociar-tutor-alumno.dto';

type GrupoCiclo = {
  grupoId: number;
  cicloId: number;
};

@Injectable()
export class TutoresService {
  constructor(private readonly prisma: PrismaService) {}

  async listarAlumnosVinculados(usuario: UsuarioAutenticado) {
    const tutor = await this.obtenerTutorDeUsuario(usuario);
    const relaciones = await this.prisma.alumnoTutor.findMany({
      where: {
        tutorId: tutor.id,
        escuelaId: usuario.escuelaId,
        alumno: { escuelaId: usuario.escuelaId },
      },
      include: {
        alumno: {
          include: {
            alumnogrupo: {
              where: { escuelaId: usuario.escuelaId, activo: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                grupo: { include: { grado: true } },
                ciclo: true,
              },
            },
          },
        },
      },
    });

    const gruposCiclos = relaciones.flatMap(({ alumno }) => {
      const inscripcion = alumno.alumnogrupo[0];
      return inscripcion
        ? [{ grupoId: inscripcion.grupoId, cicloId: inscripcion.cicloId }]
        : [];
    });
    const docentesPorGrupoCiclo = await this.obtenerDocentesAsignados(
      usuario.escuelaId,
      gruposCiclos,
    );

    return relaciones
      .map(({ alumno }) => {
        const inscripcion = alumno.alumnogrupo[0] ?? null;
        const clave = inscripcion
          ? this.claveGrupoCiclo(inscripcion.grupoId, inscripcion.cicloId)
          : null;

        return {
          id: alumno.id,
          nombre: this.nombreCompleto(alumno),
          curp: alumno.curp,
          estado: inscripcion ? 'Activo' : 'Sin grupo activo',
          grado: inscripcion?.grupo.grado.nombre ?? null,
          grupo: inscripcion?.grupo.nombre ?? null,
          ciclo:
            inscripcion?.ciclo.nombre ??
            (inscripcion
              ? `${inscripcion.ciclo.fechaInicio.getUTCFullYear()}-${inscripcion.ciclo.fechaFin.getUTCFullYear()}`
              : null),
          docentesAsignados: clave
            ? docentesPorGrupoCiclo.get(clave) ?? []
            : [],
          ultimaActualizacion:
            inscripcion?.createdAt?.toISOString() ??
            alumno.createdAt?.toISOString() ??
            null,
        };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async asociarAlumno(tutorId: number, dto: AsociarTutorAlumnoDto, escuelaId: number) {
    const parentesco = dto.parentesco.trim();
    const esPrincipal = dto.esPrincipal ?? true;
    return this.prisma.$transaction(async (tx) => {
      const [tutor, alumno] = await Promise.all([
        tx.tutor.findFirst({ where: { id: tutorId, escuelaId }, select: { id: true } }),
        tx.alumno.findFirst({ where: { id: dto.alumnoId, escuelaId }, select: { id: true } }),
      ]);
      if (!tutor || !alumno) {
        throw new NotFoundException('El tutor o alumno no pertenece a la escuela.');
      }
      const existente = await tx.alumnoTutor.findFirst({
        where: { tutorId, alumnoId: alumno.id, escuelaId },
        select: { id: true },
      });
      if (existente) throw new ConflictException('El tutor ya está asociado a este alumno.');
      if (esPrincipal) {
        await tx.alumnoTutor.updateMany({
          where: { alumnoId: alumno.id, escuelaId },
          data: { esPrincipal: false },
        });
      }
      return tx.alumnoTutor.create({
        data: { tutorId, alumnoId: alumno.id, escuelaId, parentesco, esPrincipal },
        include: { tutor: true, alumno: true },
      });
    });
  }

  async obtenerAlumnoVinculado(
    usuario: UsuarioAutenticado,
    alumnoId: number,
  ) {
    const tutor = await this.obtenerTutorDeUsuario(usuario);
    const relacion = await this.prisma.alumnoTutor.findFirst({
      where: {
        tutorId: tutor.id,
        alumnoId,
        escuelaId: usuario.escuelaId,
        alumno: { escuelaId: usuario.escuelaId },
      },
      include: {
        alumno: {
          include: {
            alumnogrupo: {
              where: { escuelaId: usuario.escuelaId, activo: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                grupo: { include: { grado: true } },
                ciclo: true,
              },
            },
            alumnotutor: {
              where: { escuelaId: usuario.escuelaId },
              include: {
                tutor: {
                  select: {
                    nombre: true,
                    apellidoPaterno: true,
                    apellidoMaterno: true,
                    parentesco: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!relacion) {
      throw new NotFoundException(
        'Estudiante no encontrado o no vinculado a esta cuenta.',
      );
    }

    const alumno = relacion.alumno;
    const inscripcion = alumno.alumnogrupo[0] ?? null;
    const grupoCiclo = inscripcion
      ? [{ grupoId: inscripcion.grupoId, cicloId: inscripcion.cicloId }]
      : [];
    const docentesPorGrupoCiclo = await this.obtenerDocentesAsignados(
      usuario.escuelaId,
      grupoCiclo,
    );
    const clave = inscripcion
      ? this.claveGrupoCiclo(inscripcion.grupoId, inscripcion.cicloId)
      : null;

    return {
      id: alumno.id,
      nombre: this.nombreCompleto(alumno),
      curp: alumno.curp,
      estado: inscripcion ? 'Activo' : 'Sin grupo activo',
      grado: inscripcion?.grupo.grado.nombre ?? null,
      grupo: inscripcion?.grupo.nombre ?? null,
      ciclo:
        inscripcion?.ciclo.nombre ??
        (inscripcion
          ? `${inscripcion.ciclo.fechaInicio.getUTCFullYear()}-${inscripcion.ciclo.fechaFin.getUTCFullYear()}`
          : null),
      docentesAsignados: clave
        ? docentesPorGrupoCiclo.get(clave) ?? []
        : [],
      ultimaActualizacion:
        inscripcion?.createdAt?.toISOString() ??
        alumno.createdAt?.toISOString() ??
        null,
      matricula: alumno.matricula,
      fechaNacimiento: alumno.fechaNacimiento.toISOString(),
      nacionalidad: alumno.nacionalidad,
      genero: alumno.genero,
      correo: alumno.correo,
      telefono: alumno.telefono,
      direccion: alumno.direccion,
      turno: inscripcion?.turno ?? null,
      tutoresVinculados: alumno.alumnotutor.map(({ tutor, esPrincipal }) => ({
        nombre: this.nombreCompleto(tutor),
        parentesco: tutor.parentesco,
        esPrincipal: esPrincipal ?? false,
      })),
    };
  }

  async obtenerOpcionesCalificacionesVinculado(
    usuario: UsuarioAutenticado,
    alumnoId: number,
  ) {
    const alumno = await this.obtenerAlumnoAutorizado(usuario, alumnoId);
    const inscripciones = await this.prisma.alumnoGrupo.findMany({
      where: {
        alumnoId,
        escuelaId: usuario.escuelaId,
        grupo: { escuelaId: usuario.escuelaId },
        ciclo: { escuelaId: usuario.escuelaId },
      },
      include: {
        ciclo: true,
        grupo: { include: { grado: true } },
      },
      orderBy: { ciclo: { fechaInicio: 'desc' } },
    });

    const paresGrupoCiclo = [
      ...new Map(
        inscripciones.map((inscripcion) => [
          this.claveGrupoCiclo(inscripcion.grupoId, inscripcion.cicloId),
          {
            grupoId: inscripcion.grupoId,
            cicloId: inscripcion.cicloId,
          },
        ]),
      ).values(),
    ];
    const asignaciones =
      paresGrupoCiclo.length > 0
        ? await this.prisma.asignacionAcademica.findMany({
            where: {
              escuelaId: usuario.escuelaId,
              OR: paresGrupoCiclo,
            },
            select: {
              cicloId: true,
              grupoId: true,
              periodoEvaluacion: {
                orderBy: { numero: 'asc' },
                select: { numero: true },
              },
            },
          })
        : [];

    const periodosPorGrupoCiclo = new Map<string, Set<number>>();
    for (const asignacion of asignaciones) {
      const clave = this.claveGrupoCiclo(
        asignacion.grupoId,
        asignacion.cicloId,
      );
      const periodos = periodosPorGrupoCiclo.get(clave) ?? new Set<number>();
      for (const periodo of asignacion.periodoEvaluacion) {
        periodos.add(periodo.numero);
      }
      periodosPorGrupoCiclo.set(clave, periodos);
    }

    return {
      alumno: {
        id: alumno.id,
        nombre: this.nombreCompleto(alumno),
      },
      ciclos: inscripciones.map((inscripcion) => {
        const clave = this.claveGrupoCiclo(
          inscripcion.grupoId,
          inscripcion.cicloId,
        );
        return {
          id: inscripcion.cicloId,
          nombre: this.nombreCiclo(inscripcion.ciclo),
          fechaInicio: inscripcion.ciclo.fechaInicio.toISOString(),
          fechaFin: inscripcion.ciclo.fechaFin.toISOString(),
          estado: inscripcion.ciclo.estado,
          inscripcionActiva: inscripcion.activo ?? false,
          grado: {
            id: inscripcion.grupo.grado.id,
            nombre: inscripcion.grupo.grado.nombre,
          },
          grupo: {
            id: inscripcion.grupo.id,
            nombre: inscripcion.grupo.nombre,
          },
          periodos: [
            ...(periodosPorGrupoCiclo.get(clave) ?? new Set<number>()),
          ]
            .sort((a, b) => a - b)
            .map((numero) => ({
              numero,
              nombre: this.nombrePeriodo(numero),
            })),
        };
      }),
    };
  }

  async obtenerCalificacionesVinculado(
    usuario: UsuarioAutenticado,
    alumnoId: number,
    query: { cicloId: number; numeroPeriodo: number },
  ) {
    const alumno = await this.obtenerAlumnoAutorizado(usuario, alumnoId);
    const inscripcion = await this.prisma.alumnoGrupo.findFirst({
      where: {
        alumnoId,
        cicloId: query.cicloId,
        escuelaId: usuario.escuelaId,
        grupo: { escuelaId: usuario.escuelaId },
        ciclo: { escuelaId: usuario.escuelaId },
      },
      include: {
        ciclo: true,
        grupo: { include: { grado: true } },
      },
    });

    if (!inscripcion) {
      throw new NotFoundException(
        'No se encontró la inscripción del estudiante para el ciclo seleccionado.',
      );
    }

    const nombrePeriodo = this.nombrePeriodo(query.numeroPeriodo);
    const asignaciones = await this.prisma.asignacionAcademica.findMany({
      where: {
        escuelaId: usuario.escuelaId,
        cicloId: query.cicloId,
        grupoId: inscripcion.grupoId,
        periodoEvaluacion: { some: { numero: query.numeroPeriodo } },
      },
      select: {
        id: true,
        materia: {
          select: { id: true, clave: true, nombre: true },
        },
        periodoEvaluacion: {
          where: { numero: query.numeroPeriodo },
          select: { id: true, abierto: true },
          take: 1,
        },
      },
      orderBy: { materia: { nombre: 'asc' } },
    });

    if (asignaciones.length === 0) {
      throw new NotFoundException(
        'No hay materias configuradas para el periodo seleccionado.',
      );
    }

    const asignacionIds = asignaciones.map((asignacion) => asignacion.id);
    const calificaciones =
      asignacionIds.length > 0
        ? await this.prisma.calificacion.findMany({
            where: {
              escuelaId: usuario.escuelaId,
              alumnoId,
              asignacionAcademicaId: { in: asignacionIds },
              periodo: nombrePeriodo,
            },
            select: {
              asignacionAcademicaId: true,
              valor: true,
              observaciones: true,
              fechaRegistro: true,
            },
          })
        : [];

    const calificacionesPorAsignacion = new Map(
      calificaciones.map((calificacion) => [
        calificacion.asignacionAcademicaId,
        calificacion,
      ]),
    );
    const materias = asignaciones.map((asignacion) => {
      const calificacion = calificacionesPorAsignacion.get(asignacion.id);
      const valor = calificacion
        ? Number(calificacion.valor.toString())
        : null;
      const promedio = this.redondearPromedio(valor);
      const periodo = asignacion.periodoEvaluacion[0];

      return {
        id: asignacion.materia.id,
        clave: asignacion.materia.clave,
        nombre: asignacion.materia.nombre,
        calificacion: valor,
        promedio,
        estado: this.estadoCalificacion(promedio),
        observaciones: calificacion?.observaciones ?? null,
        fechaRegistro: calificacion?.fechaRegistro?.toISOString() ?? null,
        periodoId: periodo?.id ?? null,
        periodoAbierto: periodo?.abierto ?? null,
      };
    });
    const calificacionesValidas = materias
      .map((materia) => materia.calificacion)
      .filter((valor): valor is number => valor !== null);
    const promedioGeneral =
      calificacionesValidas.length > 0
        ? this.redondearPromedio(
            calificacionesValidas.reduce((total, valor) => total + valor, 0) /
              calificacionesValidas.length,
          )
        : null;
    const estadoGeneral =
      calificacionesValidas.length === 0
        ? 'SIN_CALIFICAR'
        : materias.some((materia) => materia.estado === 'EN_RIESGO')
          ? 'EN_RIESGO'
          : materias.some((materia) => materia.estado === 'SIN_CALIFICAR')
            ? 'SIN_CALIFICAR'
            : 'APROBADO';

    return {
      alumno: {
        id: alumno.id,
        nombre: this.nombreCompleto(alumno),
        matricula: alumno.matricula,
      },
      grado: {
        id: inscripcion.grupo.grado.id,
        nombre: inscripcion.grupo.grado.nombre,
      },
      grupo: {
        id: inscripcion.grupo.id,
        nombre: inscripcion.grupo.nombre,
      },
      inscripcionActiva: inscripcion.activo ?? false,
      ciclo: {
        id: inscripcion.ciclo.id,
        nombre: this.nombreCiclo(inscripcion.ciclo),
        fechaInicio: inscripcion.ciclo.fechaInicio.toISOString(),
        fechaFin: inscripcion.ciclo.fechaFin.toISOString(),
        estado: inscripcion.ciclo.estado,
      },
      periodo: {
        numero: query.numeroPeriodo,
        nombre: nombrePeriodo,
      },
      materias,
      resumen: {
        totalMaterias: materias.length,
        materiasCalificadas: calificacionesValidas.length,
        promedioGeneral,
        estadoGeneral,
      },
    };
  }

  async listar(escuelaId: number, search?: string) {
    await this.validarEscuela(escuelaId);
    const termino = search?.trim();
    const tutores = await this.prisma.tutor.findMany({
      where: {
        escuelaId,
        ...(termino
          ? {
              OR: [
                { nombre: { contains: termino, mode: 'insensitive' } },
                { apellidoPaterno: { contains: termino, mode: 'insensitive' } },
                { curp: { contains: termino, mode: 'insensitive' } },
                { correo: { contains: termino, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { alumnotutor: { include: { alumno: true } } },
      orderBy: [{ apellidoPaterno: 'asc' }, { nombre: 'asc' }],
    });

    return tutores.map((tutor) => this.mapearTutor(tutor));
  }

  async obtenerPorId(id: number, escuelaId: number) {
    await this.validarEscuela(escuelaId);
    const tutor = await this.prisma.tutor.findFirst({
      where: { id, escuelaId },
      include: { alumnotutor: { include: { alumno: true } } },
    });

    if (!tutor) {
      throw new NotFoundException(`Tutor con id ${id} no encontrado`);
    }

    return this.mapearTutor(tutor);
  }

  async crear(dto: CrearTutorDto) {
    const curp = dto.curp.trim().toUpperCase();
    const correo = dto.email?.trim().toLowerCase() || null;
    await this.validarEscuela(dto.escuelaId);

    const existente = await this.prisma.tutor.findFirst({
      where: {
        escuelaId: dto.escuelaId,
        curp,
      },
      select: { curp: true },
    });

    if (existente?.curp === curp) {
      throw new ConflictException(
        'Ya existe un tutor registrado con este CURP en la institución.',
      );
    }
    try {
      const tutor = await this.prisma.$transaction(async (tx) => {
        if (dto.alumnoId) {
          const alumno = await tx.alumno.findFirst({
            where: { id: dto.alumnoId, escuelaId: dto.escuelaId },
            select: { id: true },
          });
          if (!alumno) {
            throw new NotFoundException(
              `Alumno con id ${dto.alumnoId} no encontrado en la escuela`,
            );
          }

          await tx.alumnoTutor.updateMany({
            where: { alumnoId: dto.alumnoId, escuelaId: dto.escuelaId },
            data: { esPrincipal: false },
          });
        }

        return tx.tutor.create({
          data: {
            escuelaId: dto.escuelaId,
            nombre: dto.nombre.trim(),
            apellidoPaterno: dto.apellidoPaterno.trim(),
            apellidoMaterno: dto.apellidoMaterno?.trim() || null,
            curp,
            parentesco: dto.parentesco.trim(),
            correo,
            telefono: dto.telefono.trim(),
            direccion: dto.direccion?.trim() || null,
            ...(dto.alumnoId
              ? {
                  alumnotutor: {
                    create: {
                      escuelaId: dto.escuelaId,
                      alumnoId: dto.alumnoId,
                      esPrincipal: true,
                    },
                  },
                }
              : {}),
          },
          include: { alumnotutor: true },
        });
      });

      return this.mapearTutor(tutor);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : '';
        if (target.includes('curp')) {
          throw new ConflictException(
            'Ya existe un tutor registrado con este CURP en la institución.',
          );
        }
        throw new ConflictException('No fue posible registrar el tutor por un dato duplicado.');
      }
      throw error;
    }
  }

  async obtenerReportesVinculado(
    usuario: UsuarioAutenticado,
    alumnoId: number,
  ) {
    const alumno = await this.obtenerAlumnoAutorizado(
      usuario,
      alumnoId,
    );

    const reportes = await this.prisma.reporteAlumno.findMany({
      where: {
        alumnoId: alumno.id,
        escuelaId: usuario.escuelaId,
        ciclo: { escuelaId: usuario.escuelaId },
        OR: [
          { docenteId: null },
          { docente: { escuelaId: usuario.escuelaId } },
        ],
      },
      select: {
        id: true,
        tipo: true,
        asunto: true,
        descripcion: true,
        estado: true,
        fecha: true,
        updatedAt: true,
        ciclo: {
          select: {
            id: true,
            nombre: true,
            fechaInicio: true,
            fechaFin: true,
          },
        },
        docente: {
          select: {
            nombre: true,
            apellidoPaterno: true,
            apellidoMaterno: true,
          },
        },
      },
      orderBy: [
        { fecha: 'desc' },
        { id: 'desc' },
      ],
    });

    return reportes.map((reporte) => ({
      id: reporte.id,
      tipo: reporte.tipo,
      asunto: reporte.asunto,
      descripcion: reporte.descripcion,
      estado: reporte.estado,
      fecha: reporte.fecha,
      ultimaActualizacion: reporte.updatedAt,
      cicloId: reporte.ciclo.id,
      ciclo: this.nombreCiclo(reporte.ciclo),
      docente: reporte.docente
        ? [
            reporte.docente.nombre,
            reporte.docente.apellidoPaterno,
            reporte.docente.apellidoMaterno,
          ].filter(Boolean).join(' ')
        : null,
    }));
  }

  private async obtenerAlumnoAutorizado(
    usuario: UsuarioAutenticado,
    alumnoId: number,
  ) {
    const tutor = await this.obtenerTutorDeUsuario(usuario);
    const relacion = await this.prisma.alumnoTutor.findFirst({
      where: {
        tutorId: tutor.id,
        alumnoId,
        escuelaId: usuario.escuelaId,
        alumno: { escuelaId: usuario.escuelaId },
      },
      select: {
        alumno: {
          select: {
            id: true,
            matricula: true,
            nombre: true,
            apellidoPaterno: true,
            apellidoMaterno: true,
          },
        },
      },
    });

    if (!relacion) {
      throw new NotFoundException(
        'Estudiante no encontrado o no vinculado a esta cuenta.',
      );
    }

    return relacion.alumno;
  }

  private nombreCiclo(ciclo: {
    nombre: string | null;
    fechaInicio: Date;
    fechaFin: Date;
  }): string {
    return (
      ciclo.nombre ??
      `${ciclo.fechaInicio.getUTCFullYear()}-${ciclo.fechaFin.getUTCFullYear()}`
    );
  }

  private nombrePeriodo(numero: number): string {
    return `Periodo ${numero}`;
  }

  private redondearPromedio(valor: number | null): number | null {
    return valor === null ? null : Number(valor.toFixed(1));
  }

  private estadoCalificacion(
    promedio: number | null,
  ): 'SIN_CALIFICAR' | 'APROBADO' | 'EN_RIESGO' {
    if (promedio === null) return 'SIN_CALIFICAR';
    return promedio >= 6 ? 'APROBADO' : 'EN_RIESGO';
  }

  private async obtenerTutorDeUsuario(usuario: UsuarioAutenticado) {
    const tutor = await this.prisma.tutor.findFirst({
      where: {
        usuarioId: usuario.sub,
        escuelaId: usuario.escuelaId,
      },
      select: { id: true },
    });

    if (!tutor) {
      throw new NotFoundException(
        'La cuenta autenticada no tiene un perfil de tutor vinculado.',
      );
    }

    return tutor;
  }

  private async obtenerDocentesAsignados(
    escuelaId: number,
    gruposCiclos: GrupoCiclo[],
  ): Promise<Map<string, string[]>> {
    const unicos = [
      ...new Map(
        gruposCiclos.map((grupoCiclo) => [
          this.claveGrupoCiclo(grupoCiclo.grupoId, grupoCiclo.cicloId),
          grupoCiclo,
        ]),
      ).values(),
    ];
    if (unicos.length === 0) return new Map();

    const asignaciones = await this.prisma.asignacionAcademica.findMany({
      where: {
        escuelaId,
        activo: true,
        OR: unicos,
      },
      select: {
        grupoId: true,
        cicloId: true,
        docente: {
          select: {
            nombre: true,
            apellidoPaterno: true,
            apellidoMaterno: true,
          },
        },
      },
    });
    const docentesPorGrupoCiclo = new Map<string, string[]>();

    for (const asignacion of asignaciones) {
      const clave = this.claveGrupoCiclo(
        asignacion.grupoId,
        asignacion.cicloId,
      );
      const docentes = docentesPorGrupoCiclo.get(clave) ?? [];
      const nombre = this.nombreCompleto(asignacion.docente);
      if (nombre && !docentes.includes(nombre)) docentes.push(nombre);
      docentesPorGrupoCiclo.set(clave, docentes);
    }

    return docentesPorGrupoCiclo;
  }

  private claveGrupoCiclo(grupoId: number, cicloId: number): string {
    return `${grupoId}:${cicloId}`;
  }

  private nombreCompleto(persona: {
    nombre: string;
    apellidoPaterno: string;
    apellidoMaterno?: string | null;
  }): string {
    return [
      persona.nombre,
      persona.apellidoPaterno,
      persona.apellidoMaterno,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  private async validarEscuela(escuelaId: number) {
    const escuela = await this.prisma.escuela.findUnique({
      where: { id: escuelaId },
      select: { id: true },
    });
    if (!escuela) {
      throw new NotFoundException(`Escuela con id ${escuelaId} no encontrada`);
    }
  }

  private mapearTutor(tutor: any) {
    return {
      id: tutor.id,
      escuelaId: tutor.escuelaId,
      nombre: tutor.nombre,
      apellidoPaterno: tutor.apellidoPaterno,
      apellidoMaterno: tutor.apellidoMaterno,
      curp: tutor.curp,
      telefono: tutor.telefono,
      email: tutor.correo,
      correo: tutor.correo,
      parentesco: tutor.parentesco,
      direccion: tutor.direccion,
      alumnos: tutor.alumnotutor?.map((relacion: any) => relacion.alumno) ?? [],
      createdAt: tutor.createdAt,
    };
  }
}
