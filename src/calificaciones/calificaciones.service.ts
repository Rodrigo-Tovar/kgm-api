import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

type CalificacionEntrada = {
  alumnoId: number;
  valor: number | null;
  observaciones?: string | null;
};

@Injectable()
export class CalificacionesService {
  constructor(private readonly prisma: PrismaService) {}

  async obtenerOpciones(usuario: UsuarioAutenticado) {
    const asignaciones = await this.prisma.asignacionAcademica.findMany({
      where: {
        escuelaId: usuario.escuelaId,
        ...(usuario.rol === 'DOCENTE'
          ? { docente: { usuarioId: usuario.sub, estado: 'ACTIVO' } }
          : {}),
      },
      include: {
        ciclo: {
          select: { nombre: true, fechaInicio: true, fechaFin: true },
        },
        grupo: {
          include: { grado: { select: { nombre: true } } },
        },
        materia: {
          select: { id: true, nombre: true, numeroPeriodos: true },
        },
        docente: {
          select: {
            nombre: true,
            apellidoPaterno: true,
            apellidoMaterno: true,
          },
        },
        periodoEvaluacion: {
          orderBy: { numero: 'asc' },
          select: { id: true, numero: true, abierto: true },
        },
      },
      orderBy: [
        { ciclo: { fechaInicio: 'desc' } },
        { grupo: { gradoId: 'asc' } },
        { grupo: { nombre: 'asc' } },
        { materia: { nombre: 'asc' } },
      ],
    });

    return {
      asignaciones: asignaciones.map((asignacion) => ({
        id: asignacion.id,
        cicloId: asignacion.cicloId,
        ciclo: this.nombreCiclo(asignacion.ciclo),
        grado: asignacion.grupo.grado.nombre,
        grupoId: asignacion.grupoId,
        grupo: asignacion.grupo.nombre,
        materiaId: asignacion.materiaId,
        materia: asignacion.materia.nombre,
        docente: this.nombrePersona(asignacion.docente),
        periodos: asignacion.periodoEvaluacion.map((periodo) => ({
          ...periodo,
          nombre: this.nombrePeriodo(periodo.numero),
        })),
      })),
    };
  }

  async obtenerCalificaciones(
    usuario: UsuarioAutenticado,
    asignacionId: number,
    periodoId: number,
  ) {
    const asignacion = await this.obtenerAsignacionPermitida(
      usuario,
      asignacionId,
    );
    const periodo = await this.obtenerPeriodo(
      usuario.escuelaId,
      asignacionId,
      periodoId,
    );
    const nombrePeriodo = this.nombrePeriodo(periodo.numero);

    const [inscripciones, calificaciones] = await Promise.all([
      this.prisma.alumnoGrupo.findMany({
        where: {
          escuelaId: usuario.escuelaId,
          cicloId: asignacion.cicloId,
          grupoId: asignacion.grupoId,
        },
        include: {
          alumno: {
            select: {
              id: true,
              nombre: true,
              apellidoPaterno: true,
              apellidoMaterno: true,
            },
          },
        },
        orderBy: [
          { alumno: { apellidoPaterno: 'asc' } },
          { alumno: { apellidoMaterno: 'asc' } },
          { alumno: { nombre: 'asc' } },
        ],
      }),
      this.prisma.calificacion.findMany({
        where: {
          escuelaId: usuario.escuelaId,
          asignacionAcademicaId: asignacionId,
          periodo: nombrePeriodo,
        },
        select: {
          alumnoId: true,
          valor: true,
          observaciones: true,
        },
      }),
    ]);

    const calificacionesPorAlumno = new Map(
      calificaciones.map((calificacion) => [calificacion.alumnoId, calificacion]),
    );

    return {
      asignacion: {
        id: asignacion.id,
        ciclo: this.nombreCiclo(asignacion.ciclo),
        grado: asignacion.grupo.grado.nombre,
        grupo: asignacion.grupo.nombre,
        materia: asignacion.materia.nombre,
        docente: this.nombrePersona(asignacion.docente),
      },
      periodo: {
        id: periodo.id,
        numero: periodo.numero,
        nombre: nombrePeriodo,
        abierto: periodo.abierto,
      },
      alumnos: inscripciones.map(({ alumno }) => {
        const calificacion = calificacionesPorAlumno.get(alumno.id);
        return {
          id: alumno.id,
          nombre: this.nombrePersona(alumno),
          actual: calificacion ? Number(calificacion.valor) : null,
          observaciones: calificacion?.observaciones ?? '',
        };
      }),
    };
  }

  async obtenerHistorial(
    usuario: UsuarioAutenticado,
    asignacionId: number,
    periodoId: number,
  ) {
    await this.obtenerAsignacionPermitida(usuario, asignacionId);
    const periodo = await this.obtenerPeriodo(
      usuario.escuelaId,
      asignacionId,
      periodoId,
    );

    const cambios = await this.prisma.historialCalificacion.findMany({
      where: {
        escuelaId: usuario.escuelaId,
        asignacionAcademicaId: asignacionId,
        periodo: this.nombrePeriodo(periodo.numero),
      },
      include: {
        alumno: {
          select: {
            nombre: true,
            apellidoPaterno: true,
            apellidoMaterno: true,
          },
        },
        actor: { select: { email: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return cambios.map((cambio) => ({
      id: cambio.id,
      alumno: this.nombrePersona(cambio.alumno),
      anterior: cambio.valorAnterior === null ? null : Number(cambio.valorAnterior),
      nueva: cambio.valorNuevo === null ? null : Number(cambio.valorNuevo),
      observacionesAnteriores: cambio.observacionesAnteriores,
      observacionesNuevas: cambio.observacionesNuevas,
      usuario: cambio.actor.email,
      fecha: cambio.createdAt?.toISOString() ?? null,
    }));
  }

  async actualizarEstadoPeriodo(
    usuario: UsuarioAutenticado,
    asignacionId: number,
    periodoId: number,
    abierto: boolean,
  ) {
    await this.obtenerAsignacionPermitida(usuario, asignacionId);
    await this.obtenerPeriodo(usuario.escuelaId, asignacionId, periodoId);

    await this.prisma.periodoEvaluacion.update({
      where: { id: periodoId },
      data: { abierto },
    });

    return {
      id: periodoId,
      abierto,
      mensaje: abierto
        ? 'El periodo quedó abierto para edición.'
        : 'El periodo quedó cerrado para edición.',
    };
  }

  async actualizarCalificaciones(
    usuario: UsuarioAutenticado,
    asignacionId: number,
    periodoId: number,
    entradas: CalificacionEntrada[],
  ) {
    const asignacion = await this.obtenerAsignacionPermitida(
      usuario,
      asignacionId,
    );
    const periodo = await this.obtenerPeriodo(
      usuario.escuelaId,
      asignacionId,
      periodoId,
    );
    if (!periodo.abierto) {
      throw new ForbiddenException(
        'El periodo está cerrado y no admite cambios de calificaciones.',
      );
    }

    const idsAlumnos = entradas.map((entrada) => entrada.alumnoId);
    if (new Set(idsAlumnos).size !== idsAlumnos.length) {
      throw new BadRequestException(
        'No se puede incluir al mismo alumno más de una vez.',
      );
    }

    const inscripciones = await this.prisma.alumnoGrupo.findMany({
      where: {
        escuelaId: usuario.escuelaId,
        cicloId: asignacion.cicloId,
        grupoId: asignacion.grupoId,
        alumnoId: { in: idsAlumnos },
        activo: true,
      },
      select: { alumnoId: true },
    });
    const alumnosInscritos = new Set(
      inscripciones.map((inscripcion) => inscripcion.alumnoId),
    );
    if (idsAlumnos.some((id) => !alumnosInscritos.has(id))) {
      throw new BadRequestException(
        'Una o más personas no pertenecen al grupo activo de esta asignación.',
      );
    }

    const nombrePeriodo = this.nombrePeriodo(periodo.numero);
    let cantidadActualizada = 0;
    await this.prisma.$transaction(async (tx) => {
      const periodoAbierto = await tx.periodoEvaluacion.updateMany({
        where: {
          id: periodoId,
          escuelaId: usuario.escuelaId,
          asignacionAcademicaId: asignacionId,
          abierto: true,
        },
        data: { abierto: true },
      });
      if (periodoAbierto.count !== 1) {
        throw new ForbiddenException(
          'El periodo está cerrado y no admite cambios de calificaciones.',
        );
      }

      for (const entrada of entradas) {
        const observaciones = entrada.observaciones?.trim() || null;
        if (entrada.valor === null && observaciones) {
          throw new BadRequestException(
            'No se pueden guardar observaciones sin una calificación.',
          );
        }

        const anterior = await tx.calificacion.findUnique({
          where: {
            asignacionAcademicaId_alumnoId_periodo: {
              asignacionAcademicaId: asignacionId,
              alumnoId: entrada.alumnoId,
              periodo: nombrePeriodo,
            },
          },
        });
        const valorAnterior = anterior ? Number(anterior.valor) : null;
        const observacionesAnteriores = anterior?.observaciones ?? null;

        if (
          valorAnterior === entrada.valor &&
          observacionesAnteriores === observaciones
        ) {
          continue;
        }

        await tx.historialCalificacion.create({
          data: {
            escuelaId: usuario.escuelaId,
            asignacionAcademicaId: asignacionId,
            alumnoId: entrada.alumnoId,
            periodo: nombrePeriodo,
            valorAnterior,
            valorNuevo: entrada.valor,
            observacionesAnteriores,
            observacionesNuevas: observaciones,
            actorUsuarioId: usuario.sub,
          },
        });

        if (entrada.valor === null) {
          if (anterior) {
            await tx.calificacion.delete({ where: { id: anterior.id } });
          }
        } else if (anterior) {
          await tx.calificacion.update({
            where: { id: anterior.id },
            data: { valor: entrada.valor, observaciones },
          });
        } else {
          await tx.calificacion.create({
            data: {
              escuelaId: usuario.escuelaId,
              asignacionAcademicaId: asignacionId,
              alumnoId: entrada.alumnoId,
              periodo: nombrePeriodo,
              valor: entrada.valor,
              observaciones,
            },
          });
        }
        cantidadActualizada += 1;
      }
    });

    return {
      actualizadas: cantidadActualizada,
      mensaje: 'Las calificaciones se actualizaron correctamente.',
    };
  }

  private async obtenerAsignacionPermitida(
    usuario: UsuarioAutenticado,
    asignacionId: number,
  ) {
    const asignacion = await this.prisma.asignacionAcademica.findFirst({
      where: {
        id: asignacionId,
        escuelaId: usuario.escuelaId,
        ...(usuario.rol === 'DOCENTE'
          ? { docente: { usuarioId: usuario.sub, estado: 'ACTIVO' } }
          : {}),
      },
      include: {
        ciclo: {
          select: { nombre: true, fechaInicio: true, fechaFin: true },
        },
        grupo: {
          include: { grado: { select: { nombre: true } } },
        },
        materia: { select: { nombre: true } },
        docente: {
          select: {
            nombre: true,
            apellidoPaterno: true,
            apellidoMaterno: true,
          },
        },
      },
    });

    if (!asignacion) {
      throw new NotFoundException(
        'La asignación no existe o no está disponible para este usuario.',
      );
    }
    return asignacion;
  }

  private async obtenerPeriodo(
    escuelaId: number,
    asignacionAcademicaId: number,
    periodoId: number,
  ) {
    const periodo = await this.prisma.periodoEvaluacion.findFirst({
      where: {
        id: periodoId,
        escuelaId,
        asignacionAcademicaId,
      },
    });
    if (!periodo) {
      throw new NotFoundException(
        'El periodo no existe para la asignación seleccionada.',
      );
    }
    return periodo;
  }

  private nombreCiclo(ciclo: {
    nombre: string | null;
    fechaInicio: Date;
    fechaFin: Date;
  }) {
    return (
      ciclo.nombre ??
      `${ciclo.fechaInicio.getUTCFullYear()}-${ciclo.fechaFin.getUTCFullYear()}`
    );
  }

  private nombrePeriodo(numero: number) {
    return `Periodo ${numero}`;
  }

  private nombrePersona(persona: {
    nombre: string;
    apellidoPaterno?: string | null;
    apellidoMaterno?: string | null;
  }) {
    return [persona.nombre, persona.apellidoPaterno, persona.apellidoMaterno]
      .filter(Boolean)
      .join(' ');
  }
}
