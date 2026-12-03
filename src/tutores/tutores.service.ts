import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CrearTutorDto } from './dto/crear-tutor.dto';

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
