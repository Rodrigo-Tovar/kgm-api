import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CrearAsignacionAlumnoDto } from './dto/crear-asignacion-alumno.dto';
import { ActualizarAlumnoDto } from './dto/actualizar-alumno.dto';
import { CrearAlumnoDto } from './dto/crear-alumno.dto';

@Injectable()
export class AlumnosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(escuelaId: number) {
    await this.validarEscuela(escuelaId);

    const alumnos = await this.prisma.alumno.findMany({
      where: { escuelaId },
      include: {
        alumnogrupo: {
          where: { activo: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            grupo: { include: { grado: true } },
            ciclo: true,
          },
        },
      },
      orderBy: [
        { apellidoPaterno: 'asc' },
        { apellidoMaterno: 'asc' },
        { nombre: 'asc' },
      ],
    });

    return alumnos.map((alumno) => {
      const inscripcion = alumno.alumnogrupo[0] ?? null;

      return {
        id: alumno.id,
        escuelaId: alumno.escuelaId,
        matricula: alumno.matricula,
        curp: alumno.curp,
        nombre: alumno.nombre,
        apellidoPaterno: alumno.apellidoPaterno,
        apellidoMaterno: alumno.apellidoMaterno,
        nombreCompleto: [
          alumno.nombre,
          alumno.apellidoPaterno,
          alumno.apellidoMaterno,
        ].filter(Boolean).join(' '),
        grado: inscripcion?.grupo.grado.nombre ?? null,
        grupo: inscripcion?.grupo.nombre ?? null,
        cicloEscolar: inscripcion?.ciclo.nombre ?? null,
        turno: inscripcion?.turno ?? null,
        estado: inscripcion ? 'Activo' : 'Sin asignación',
      };
    });
  }
  async crear(dto: CrearAlumnoDto) {
    await this.validarEscuela(dto.escuelaId);

    const curp = dto.curp.trim().toUpperCase();

    const inicial = (valor?: string): string =>
      valor?.trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .match(/[A-Z]/)?.[0] ?? '';

    const nombreInicial = inicial(dto.nombre);
    const paternoInicial = inicial(dto.apellidoPaterno);
    const maternoInicial = inicial(dto.apellidoMaterno);

    if (!nombreInicial || !paternoInicial) {
      throw new BadRequestException(
        'El nombre y apellido paterno deben contener letras.',
      );
    }

    const iniciales =
      nombreInicial + paternoInicial + maternoInicial;

    const existente = await this.prisma.alumno.findFirst({
      where: { curp },
    });

    if (existente) {
      throw new ConflictException(
        'Ya existe un alumno con esa CURP.',
      );
    }

    if ((dto.grupoId === undefined) !== (dto.cicloId === undefined)) {
      throw new BadRequestException(
        'Para registrar una inscripción se requieren grupoId y cicloId.',
      );
    }

    if (dto.grupoId !== undefined && dto.cicloId !== undefined) {
      const [grupo, ciclo] = await Promise.all([
        this.prisma.grupo.findFirst({
          where: {
            id: dto.grupoId,
            escuelaId: dto.escuelaId,
          },
        }),
        this.prisma.cicloEscolar.findFirst({
          where: {
            id: dto.cicloId,
            escuelaId: dto.escuelaId,
          },
        }),
      ]);

      if (!grupo || !ciclo) {
        throw new BadRequestException(
          'El grupo o ciclo escolar no pertenece a la escuela.',
        );
      }
    }

    const parentesco = dto.tutorParentesco?.trim();

    const parentescosPermitidos = [
      'Madre',
      'Padre',
      'Abuela',
      'Abuelo',
      'Hermano/a',
      'Tia',
      'Tio',
      'Familiar',
      'Tutor legal',
      'Otro',
    ];

    if (dto.tutorId !== undefined &&
        (!parentesco || !parentescosPermitidos.includes(parentesco))) {
      throw new BadRequestException(
        'Selecciona un parentesco valido para el tutor.',
      );
    }

    if (dto.tutorId === undefined && parentesco) {
      throw new BadRequestException(
        'Selecciona un tutor para indicar su parentesco.',
      );
    }

    if (dto.tutorId !== undefined) {
      const tutor = await this.prisma.tutor.findFirst({
        where: {
          id: dto.tutorId,
          escuelaId: dto.escuelaId,
        },
        select: { id: true },
      });

      if (!tutor) {
        throw new NotFoundException(
          'El tutor seleccionado no existe en esta escuela.',
        );
      }
    }

    const alumno = await this.prisma.$transaction(async (tx) => {
      const [secuencia] = await tx.$queryRaw<
        { consecutivo: bigint }[]
      >`SELECT nextval('alumno_matricula_seq') AS consecutivo`;

      const consecutivo = secuencia.consecutivo
        .toString()
        .padStart(3, '0');

      const matricula = `A-${iniciales}-${consecutivo}`;

      const nuevoAlumno = await tx.alumno.create({
        data: {
          escuelaId: dto.escuelaId,
          matricula,
          curp,
          nombre: dto.nombre.trim(),
          apellidoPaterno: dto.apellidoPaterno.trim(),
          apellidoMaterno: dto.apellidoMaterno?.trim() || null,
          fechaNacimiento: new Date(dto.fechaNacimiento),
          nacionalidad: dto.nacionalidad ?? null,
          genero: dto.genero ?? null,
          direccion: dto.direccion ?? null,
          telefono: dto.telefono ?? null,
          correo: dto.correo ?? null,
        },
      });

      if (dto.grupoId !== undefined && dto.cicloId !== undefined) {
        await tx.alumnoGrupo.create({
          data: {
            escuelaId: dto.escuelaId,
            alumnoId: nuevoAlumno.id,
            grupoId: dto.grupoId,
            cicloId: dto.cicloId,
            activo: true,
            fechaIngreso: new Date(),
          },
        });
      }

      if (dto.tutorId !== undefined) {
        await tx.alumnoTutor.create({
          data: {
            escuelaId: dto.escuelaId,
            alumnoId: nuevoAlumno.id,
            tutorId: dto.tutorId,
            parentesco,
            esPrincipal: true,
          },
        });
      }

      return nuevoAlumno;
    }).catch((error: unknown) => {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe un alumno con esa matricula o CURP.',
        );
      }

      throw error;
    });

    return this.obtenerPorId(alumno.id, dto.escuelaId);
  }
  async obtenerPorId(id: number, escuelaId: number) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id, escuelaId },
      include: {
        alumnogrupo: {
          where: { activo: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            grupo: { include: { grado: true } },
            ciclo: true,
          },
        },
        alumnotutor: {
          where: { esPrincipal: true },
          take: 1,
          include: { tutor: true },
        },
        expedienteacademico: true,
      },
    });

    if (!alumno) {
      throw new NotFoundException(`Alumno con id ${id} no encontrado`);
    }

    const inscripcion = alumno.alumnogrupo[0] ?? null;
    const relacionTutor = alumno.alumnotutor[0];

    const tutorPrincipal = relacionTutor
      ? {
          ...relacionTutor.tutor,
          parentesco:
            relacionTutor.parentesco ?? relacionTutor.tutor.parentesco,
        }
      : null;

    return {
      id: alumno.id,
      escuelaId: alumno.escuelaId,
      matricula: alumno.matricula,
      curp: alumno.curp,
      nombre: alumno.nombre,
      apellidoPaterno: alumno.apellidoPaterno,
      apellidoMaterno: alumno.apellidoMaterno,
      fechaNacimiento: alumno.fechaNacimiento,
      nacionalidad: alumno.nacionalidad,
      genero: alumno.genero,
      direccion: alumno.direccion,
      telefono: alumno.telefono,
      correo: alumno.correo,
      datosEscolares: inscripcion
        ? {
            alumnoGrupoId: inscripcion.id,
            grado: inscripcion.grupo.grado.nombre,
            gradoId: inscripcion.grupo.gradoId,
            grupo: inscripcion.grupo.nombre,
            grupoId: inscripcion.grupoId,
            cicloEscolar: inscripcion.ciclo.nombre,
            cicloId: inscripcion.cicloId,
            activo: inscripcion.activo,
            turno: inscripcion.turno,
            fechaIngreso: inscripcion.fechaIngreso,
            observaciones: inscripcion.observaciones,
          }
        : null,
      tutorPrincipal,
      expedienteAcademico: alumno.expedienteacademico,
    };
  }

  async listarAsignaciones(escuelaId: number) {
    await this.validarEscuela(escuelaId);
    const alumnos = await this.prisma.alumno.findMany({
      where: { escuelaId },
      include: {
        alumnogrupo: {
          orderBy: { createdAt: 'desc' },
          include: {
            grupo: { include: { grado: true } },
            ciclo: true,
          },
        },
      },
      orderBy: [
        { apellidoPaterno: 'asc' },
        { apellidoMaterno: 'asc' },
        { nombre: 'asc' },
      ],
    });

    return alumnos.map((alumno) => {
      const asignaciones = [...alumno.alumnogrupo].sort(
        (a, b) => b.ciclo.fechaInicio.getTime() - a.ciclo.fechaInicio.getTime(),
      );

      return {
        id: alumno.id,
        nombre: [alumno.nombre, alumno.apellidoPaterno, alumno.apellidoMaterno]
          .filter(Boolean)
          .join(' '),
        curp: alumno.curp,
        estado: asignaciones.some((asignacion) => asignacion.activo)
          ? 'Activo'
          : 'Sin asignaciÃ³n',
        asignaciones: asignaciones.map((asignacion) => ({
          cicloId: asignacion.cicloId,
          cicloEscolar:
            asignacion.ciclo.nombre ??
            `${asignacion.ciclo.fechaInicio.getUTCFullYear()}-${asignacion.ciclo.fechaFin.getUTCFullYear()}`,
          gradoId: asignacion.grupo.gradoId,
          grado: asignacion.grupo.grado.nombre,
          grupoId: asignacion.grupoId,
          grupo: asignacion.grupo.nombre,
          estado: asignacion.activo ? 'Activo' : 'Inactivo',
          observaciones: asignacion.observaciones ?? '',
        })),
      };
    });
  }

  async obtenerOpcionesAsignacion(escuelaId: number) {
    await this.validarEscuela(escuelaId);
    const [ciclos, grados, grupos] = await Promise.all([
      this.prisma.cicloEscolar.findMany({
        where: { escuelaId },
        orderBy: { fechaInicio: 'desc' },
        select: { id: true, nombre: true, fechaInicio: true, fechaFin: true },
      }),
      this.prisma.grado.findMany({
        where: { escuelaId },
        orderBy: { id: 'asc' },
        select: { id: true, nombre: true },
      }),
      this.prisma.grupo.findMany({
        where: { escuelaId },
        orderBy: [{ gradoId: 'asc' }, { nombre: 'asc' }],
        select: { id: true, gradoId: true, nombre: true },
      }),
    ]);

    return {
      ciclos: ciclos.map((ciclo) => ({
        id: ciclo.id,
        nombre:
          ciclo.nombre ??
          `${ciclo.fechaInicio.getUTCFullYear()}-${ciclo.fechaFin.getUTCFullYear()}`,
      })),
      grados,
      grupos,
    };
  }

  async crearAsignacion(
    alumnoId: number,
    escuelaId: number,
    dto: CrearAsignacionAlumnoDto,
  ) {
    await this.validarEscuela(escuelaId);

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, escuelaId },
      select: { id: true },
    });
    if (!alumno) {
      throw new NotFoundException(
        `Alumno con id ${alumnoId} no encontrado en la escuela`,
      );
    }

    const asignacionActiva = await this.prisma.alumnoGrupo.findFirst({
      where: { alumnoId, escuelaId, activo: true },
      include: {
        grupo: { include: { grado: true } },
        ciclo: true,
      },
    });
    if (asignacionActiva) {
      const cicloActual =
        asignacionActiva.ciclo.nombre ??
        `${asignacionActiva.ciclo.fechaInicio.getUTCFullYear()}-${asignacionActiva.ciclo.fechaFin.getUTCFullYear()}`;
      throw new ConflictException(
        `El alumno ya tiene una asignación activa en ${asignacionActiva.grupo.grado.nombre} ${asignacionActiva.grupo.nombre} para el ciclo ${cicloActual}. Solo puede tener una asignación activa a la vez.`,
      );
    }

    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: { id: dto.cicloId, escuelaId },
      select: { id: true },
    });
    if (!ciclo) {
      throw new NotFoundException(
        `Ciclo escolar con id ${dto.cicloId} no encontrado en la escuela`,
      );
    }

    const grado = await this.prisma.grado.findFirst({
      where: { id: dto.gradoId, escuelaId },
      select: { id: true },
    });
    if (!grado) {
      throw new NotFoundException(
        `Grado con id ${dto.gradoId} no encontrado en la escuela`,
      );
    }

    const grupo = await this.prisma.grupo.findFirst({
      where: { id: dto.grupoId, escuelaId, gradoId: dto.gradoId },
      include: { grado: { select: { escuelaId: true } } },
    });
    if (!grupo || grupo.grado.escuelaId !== escuelaId) {
      throw new NotFoundException(
        `Grupo con id ${dto.grupoId} no encontrado en la escuela`,
      );
    }

    const existente = await this.prisma.alumnoGrupo.findUnique({
      where: {
        alumnoId_cicloId: { alumnoId, cicloId: dto.cicloId },
      },
      include: {
        grupo: { include: { grado: true } },
      },
    });
    if (existente) {
      throw new ConflictException(
        existente.activo
          ? `El alumno ya estÃ¡ asignado a ${existente.grupo.grado.nombre} ${existente.grupo.nombre} en ese ciclo escolar.`
          : 'El alumno ya tiene un registro de asignaciÃ³n para ese ciclo escolar.',
      );
    }

    try {
      await this.prisma.alumnoGrupo.create({
        data: {
          escuelaId,
          alumnoId,
          cicloId: dto.cicloId,
          grupoId: dto.grupoId,
          activo: true,
          fechaIngreso: new Date(),
          observaciones: dto.observaciones?.trim() || null,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'El alumno ya tiene una asignación activa o un registro previo para ese ciclo escolar.',
        );
      }
      throw error;
    }

    const alumnos = await this.listarAsignaciones(escuelaId);
    const alumnoActualizado = alumnos.find((item) => item.id === alumnoId);
    if (!alumnoActualizado) {
      throw new NotFoundException(
        `Alumno con id ${alumnoId} no encontrado despuÃ©s de asignarlo`,
      );
    }
    return alumnoActualizado;
  }

  async actualizar(
    id: number,
    dto: ActualizarAlumnoDto,
    escuelaId: number,
  ) {
    const existe = await this.prisma.alumno.findFirst({
      where: { id, escuelaId },
      include: {
        alumnogrupo: {
          where: { activo: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!existe) {
      throw new NotFoundException(`Alumno con id ${id} no encontrado`);
    }

    const {
      turno,
      fechaIngreso,
      observaciones,
      fechaNacimiento,
      ...datosAlumno
    } = dto;

    const hoy = new Date();
    hoy.setUTCHours(0, 0, 0, 0);

    const fechaNacimientoFinal = fechaNacimiento
      ? new Date(fechaNacimiento)
      : existe.fechaNacimiento;

    if (Number.isNaN(fechaNacimientoFinal.getTime())) {
      throw new BadRequestException('La fecha de nacimiento no es válida.');
    }

    if (fechaNacimientoFinal >= hoy) {
      throw new BadRequestException(
        'La fecha de nacimiento debe ser anterior a hoy.',
      );
    }

    const inscripcionActual = existe.alumnogrupo[0] ?? null;

    if (inscripcionActual) {
      const turnoFinal = turno ?? inscripcionActual.turno;

      if (!turnoFinal) {
        throw new BadRequestException(
          'El turno es obligatorio para un alumno con inscripción activa.',
        );
      }

      if (!['Matutino', 'Vespertino'].includes(turnoFinal)) {
        throw new BadRequestException('El turno seleccionado no es válido.');
      }

      const fechaIngresoFinal = fechaIngreso
        ? new Date(fechaIngreso)
        : inscripcionActual.fechaIngreso;

      if (fechaIngresoFinal) {
        if (Number.isNaN(fechaIngresoFinal.getTime())) {
          throw new BadRequestException('La fecha de ingreso no es válida.');
        }

        if (fechaIngresoFinal > hoy) {
          throw new BadRequestException(
            'La fecha de ingreso no puede ser futura.',
          );
        }

        if (fechaIngresoFinal < fechaNacimientoFinal) {
          throw new BadRequestException(
            'La fecha de ingreso no puede ser anterior a la fecha de nacimiento.',
          );
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.alumno.update({
        where: { id },
        data: {
          ...datosAlumno,
          ...(fechaNacimiento
            ? { fechaNacimiento: fechaNacimientoFinal }
            : {}),
        },
      });

      const actualizaInscripcion =
        turno !== undefined ||
        fechaIngreso !== undefined ||
        observaciones !== undefined;

      if (actualizaInscripcion) {
        if (!inscripcionActual) {
          throw new NotFoundException(
            `El alumno con id ${id} no tiene una inscripción activa`,
          );
        }

        await tx.alumnoGrupo.update({
          where: { id: inscripcionActual.id },
          data: {
            ...(turno !== undefined ? { turno } : {}),
            ...(fechaIngreso !== undefined
              ? { fechaIngreso: new Date(fechaIngreso) }
              : {}),
            ...(observaciones !== undefined ? { observaciones } : {}),
          },
        });
      }
    });

    return this.obtenerPorId(id, escuelaId);
  }

  private async validarEscuela(escuelaId: number) {
    const escuela = await this.prisma.escuela.findUnique({
      where: { id: escuelaId },
      select: { id: true },
    });
    if (!escuela) {
      throw new NotFoundException(
        `Escuela con id ${escuelaId} no encontrada`,
      );
    }
  }
}
