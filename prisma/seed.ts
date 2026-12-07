import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PasswordService } from '../src/auth/password.service';
import { PrismaClient } from '../src/generated/prisma/client';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL es obligatorio para ejecutar la seed.');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const fecha = (valor: string) => new Date(`${valor}T00:00:00.000Z`);

// Cuenta de demostración para QA. La seed la crea o actualiza en la escuela DEV-001.
const administradorSemilla = {
  nombre: 'Leonardo Flores Leyva',
  email: 'leonardo.flores.leyva@kgm-demo.test',
  password: 'Tigre-Planeta-23711174!',
};

async function main() {
  const escuela = await prisma.escuela.findFirst({
    where: { clave: 'DEV-001' },
  });
  const escuelaDesarrollo = escuela
    ? await prisma.escuela.update({
        where: { id: escuela.id },
        data: { nombre: 'Escuela KGM de Desarrollo' },
      })
    : await prisma.escuela.create({
        data: { nombre: 'Escuela KGM de Desarrollo', clave: 'DEV-001' },
      });

  const ciclosSemilla = [
    {
      nombre: '2025-2026',
      fechaInicio: fecha('2025-08-25'),
      fechaFin: fecha('2026-07-15'),
    },
    {
      nombre: '2026-2027',
      fechaInicio: fecha('2026-08-24'),
      fechaFin: fecha('2027-07-14'),
    },
  ];
  const ciclos = new Map<string, { id: number }>();
  for (const datos of ciclosSemilla) {
    const existente = await prisma.cicloEscolar.findFirst({
      where: { escuelaId: escuelaDesarrollo.id, nombre: datos.nombre },
    });
    const ciclo = existente
      ? await prisma.cicloEscolar.update({
          where: { id: existente.id },
          data: datos,
        })
      : await prisma.cicloEscolar.create({
          data: { ...datos, escuelaId: escuelaDesarrollo.id },
        });
    ciclos.set(datos.nombre, ciclo);
  }

  const grados = new Map<string, { id: number }>();
  for (const nombre of ['1ro', '2do', '3ro', '4to', '5to', '6to']) {
    const existente = await prisma.grado.findFirst({
      where: { escuelaId: escuelaDesarrollo.id, nombre },
    });
    const grado = existente
      ? await prisma.grado.update({
          where: { id: existente.id },
          data: { nombre },
        })
      : await prisma.grado.create({
          data: { escuelaId: escuelaDesarrollo.id, nombre },
        });
    grados.set(nombre, grado);
  }

  const grupos = new Map<string, { id: number; gradoId: number }>();
  for (const nombreGrado of ['1ro', '2do', '3ro']) {
    const grado = grados.get(nombreGrado);
    if (!grado) throw new Error(`No se encontró el grado ${nombreGrado}.`);

    for (const nombreGrupo of ['A', 'B']) {
      const existente = await prisma.grupo.findFirst({
        where: {
          escuelaId: escuelaDesarrollo.id,
          gradoId: grado.id,
          nombre: nombreGrupo,
        },
      });
      const grupo = existente
        ? await prisma.grupo.update({
            where: { id: existente.id },
            data: { nombre: nombreGrupo },
          })
        : await prisma.grupo.create({
            data: {
              escuelaId: escuelaDesarrollo.id,
              gradoId: grado.id,
              nombre: nombreGrupo,
            },
          });
      grupos.set(`${nombreGrado}-${nombreGrupo}`, grupo);
    }
  }

  const materiasPorGrado = new Map<
    string,
    Array<{ id: number; numeroPeriodos: number }>
  >();
  const materiasPorClave = new Map<
    string,
    { id: number; numeroPeriodos: number }
  >();
  const nombresMaterias = ['Español', 'Matemáticas', 'Ciencias Naturales'];
  const prefijosMaterias: Record<string, string> = {
    Español: 'ESP',
    Matemáticas: 'MAT',
    'Ciencias Naturales': 'CIE',
  };
  for (const [indiceGrado, nombreGrado] of ['1ro', '2do', '3ro'].entries()) {
    const grado = grados.get(nombreGrado);
    if (!grado) throw new Error(`No se encontró el grado ${nombreGrado}.`);
    const numeroGrado = String(indiceGrado + 1).padStart(3, '0');

    const materias: Array<{ id: number; numeroPeriodos: number }> = [];
    for (const nombre of nombresMaterias) {
      const clave = `${prefijosMaterias[nombre] ?? 'MAT'}-${numeroGrado}`;
      const existente = await prisma.materia.findFirst({
        where: {
          escuelaId: escuelaDesarrollo.id,
          gradoId: grado.id,
          nombre,
        },
      });
      const materia = existente
        ? await prisma.materia.update({
            where: { id: existente.id },
            data: { clave, nombre },
          })
        : await prisma.materia.create({
            data: {
              escuelaId: escuelaDesarrollo.id,
              gradoId: grado.id,
              clave,
              nombre,
              numeroPeriodos: 2,
            },
          });
      materias.push(materia);
      materiasPorClave.set(`${nombreGrado}:${nombre}`, materia);
    }
    materiasPorGrado.set(nombreGrado, materias);
  }

  const docentesSemilla = [
    {
      curp: 'GODE900101HDFRPN01',
      nombre: 'Elena',
      apellidoPaterno: 'Cruz',
      apellidoMaterno: 'Sánchez',
      fechaNacimiento: fecha('1990-01-01'),
      telefono: '5551001001',
      correo: 'elena.cruz@demo.kgm.test',
      direccion: 'Av. Escuela 100, Centro',
      estado: 'ACTIVO',
    },
    {
      curp: 'MATT850215HDFRPN02',
      nombre: 'Carlos',
      apellidoPaterno: 'Martínez',
      apellidoMaterno: 'Torres',
      fechaNacimiento: fecha('1985-02-15'),
      telefono: '5551001002',
      correo: 'carlos.martinez@demo.kgm.test',
      direccion: 'Calle del Saber 25',
      estado: 'ACTIVO',
    },
    {
      curp: 'TORS820310MDFRPN03',
      nombre: 'Sofía',
      apellidoPaterno: 'Torres',
      apellidoMaterno: 'Ramírez',
      fechaNacimiento: fecha('1982-03-10'),
      telefono: '5551001003',
      correo: 'sofia.torres@demo.kgm.test',
      direccion: 'Privada de los Libros 12',
      estado: 'ACTIVO',
    },
    {
      curp: 'RUGM840522HDFRPN04',
      nombre: 'Miguel',
      apellidoPaterno: 'Ruiz',
      apellidoMaterno: 'Gómez',
      fechaNacimiento: fecha('1984-05-22'),
      telefono: '5551001004',
      correo: 'miguel.ruiz@demo.kgm.test',
      direccion: 'Calle Reforma 45',
      estado: 'INACTIVO',
    },
  ];
  const docentes = new Map<string, { id: number }>();
  for (const datos of docentesSemilla) {
    const existente = await prisma.docente.findFirst({
      where: { escuelaId: escuelaDesarrollo.id, curp: datos.curp },
    });
    const docente = existente
      ? await prisma.docente.update({
          where: { id: existente.id },
          data: datos,
        })
      : await prisma.docente.create({
          data: { ...datos, escuelaId: escuelaDesarrollo.id },
        });
    docentes.set(datos.curp, docente);
  }

  const alumnosSemilla = [
    {
      matricula: 'DEMO-ALU-001',
      curp: 'ALPA150410HDFRNN01',
      nombre: 'Andrés',
      apellidoPaterno: 'López',
      apellidoMaterno: 'Pérez',
      fechaNacimiento: fecha('2015-04-10'),
      genero: 'Masculino',
      nacionalidad: 'Mexicana',
      direccion: 'Calle Naranjo 10',
      telefono: '5552001001',
      correo: 'andres.lopez@alumnos.kgm.test',
      grupo: '1ro-A',
    },
    {
      matricula: 'DEMO-ALU-002',
      curp: 'BECR150822MDFRNN02',
      nombre: 'Beatriz',
      apellidoPaterno: 'Cruz',
      apellidoMaterno: 'Ramírez',
      fechaNacimiento: fecha('2015-08-22'),
      genero: 'Femenino',
      nacionalidad: 'Mexicana',
      direccion: 'Av. Roble 22',
      telefono: '5552001002',
      correo: 'beatriz.cruz@alumnos.kgm.test',
      grupo: '1ro-A',
    },
    {
      matricula: 'DEMO-ALU-003',
      curp: 'CAMA160203HDFRNN03',
      nombre: 'Camila',
      apellidoPaterno: 'Martínez',
      apellidoMaterno: 'Alonso',
      fechaNacimiento: fecha('2016-02-03'),
      genero: 'Femenino',
      nacionalidad: 'Mexicana',
      direccion: 'Calle Olmo 8',
      telefono: '5552001003',
      correo: 'camila.martinez@alumnos.kgm.test',
      grupo: '1ro-A',
    },
    {
      matricula: 'DEMO-ALU-004',
      curp: 'DASA150519MDFRNN04',
      nombre: 'Daniela',
      apellidoPaterno: 'Sánchez',
      apellidoMaterno: 'Aguilar',
      fechaNacimiento: fecha('2015-05-19'),
      genero: 'Femenino',
      nacionalidad: 'Mexicana',
      direccion: 'Cerrada del Sol 16',
      telefono: '5552001004',
      correo: 'daniela.sanchez@alumnos.kgm.test',
      grupo: '1ro-B',
    },
    {
      matricula: 'DEMO-ALU-005',
      curp: 'EVGA150911HDFRNN05',
      nombre: 'Emiliano',
      apellidoPaterno: 'Vega',
      apellidoMaterno: 'García',
      fechaNacimiento: fecha('2015-09-11'),
      genero: 'Masculino',
      nacionalidad: 'Mexicana',
      direccion: 'Calle Cedro 31',
      telefono: '5552001005',
      correo: 'emiliano.vega@alumnos.kgm.test',
      grupo: '1ro-B',
    },
    {
      matricula: 'DEMO-ALU-006',
      curp: 'FEMO140714MDFRNN06',
      nombre: 'Fernanda',
      apellidoPaterno: 'Molina',
      apellidoMaterno: 'Ortega',
      fechaNacimiento: fecha('2014-07-14'),
      genero: 'Femenino',
      nacionalidad: 'Mexicana',
      direccion: 'Privada del Parque 4',
      telefono: '5552001006',
      correo: 'fernanda.molina@alumnos.kgm.test',
      grupo: '2do-A',
    },
    {
      matricula: 'DEMO-ALU-007',
      curp: 'GOPA140126HDFRNN07',
      nombre: 'Gael',
      apellidoPaterno: 'Ponce',
      apellidoMaterno: 'Arias',
      fechaNacimiento: fecha('2014-01-26'),
      genero: 'Masculino',
      nacionalidad: 'Mexicana',
      direccion: 'Calle Jazmín 19',
      telefono: '5552001007',
      correo: 'gael.ponce@alumnos.kgm.test',
      grupo: '2do-A',
    },
    {
      matricula: 'DEMO-ALU-008',
      curp: 'HERO140630MDFRNN08',
      nombre: 'Hugo',
      apellidoPaterno: 'Reyes',
      apellidoMaterno: 'Ochoa',
      fechaNacimiento: fecha('2014-06-30'),
      genero: 'Masculino',
      nacionalidad: 'Mexicana',
      direccion: 'Av. Primavera 50',
      telefono: '5552001008',
      correo: 'hugo.reyes@alumnos.kgm.test',
      grupo: '2do-B',
    },
  ];
  const alumnos = new Map<
    string,
    { id: number; grupo: string }
  >();
  for (const datos of alumnosSemilla) {
    const { grupo: grupoNombre, ...datosAlumno } = datos;
    const existente = await prisma.alumno.findUnique({
      where: { matricula: datos.matricula },
    });
    const alumno = existente
      ? await prisma.alumno.update({
          where: { id: existente.id },
          data: { ...datosAlumno, escuelaId: escuelaDesarrollo.id },
        })
      : await prisma.alumno.create({
          data: { ...datosAlumno, escuelaId: escuelaDesarrollo.id },
        });
    alumnos.set(datos.matricula, { id: alumno.id, grupo: grupoNombre });
  }

  const tutoresSemilla = [
    {
      curp: 'TOPE800101MDFRNR01',
      nombre: 'Patricia',
      apellidoPaterno: 'Pérez',
      apellidoMaterno: 'Esquivel',
      parentesco: 'Madre',
      correo: 'patricia.perez@familias.kgm.test',
      telefono: '5553001001',
      direccion: 'Calle Naranjo 10',
      matriculas: ['DEMO-ALU-001', 'DEMO-ALU-002'],
    },
    {
      curp: 'LOCA780425HDFRNR02',
      nombre: 'Roberto',
      apellidoPaterno: 'López',
      apellidoMaterno: 'Castro',
      parentesco: 'Padre',
      correo: 'roberto.lopez@familias.kgm.test',
      telefono: '5553001002',
      direccion: 'Calle Naranjo 10',
      matriculas: ['DEMO-ALU-001'],
    },
    {
      curp: 'SAMA810909MDFRNR03',
      nombre: 'Claudia',
      apellidoPaterno: 'Sánchez',
      apellidoMaterno: 'Mora',
      parentesco: 'Madre',
      correo: 'claudia.sanchez@familias.kgm.test',
      telefono: '5553001003',
      direccion: 'Cerrada del Sol 16',
      matriculas: ['DEMO-ALU-004', 'DEMO-ALU-005'],
    },
    {
      curp: 'MOGA790318HDFRNR04',
      nombre: 'Jorge',
      apellidoPaterno: 'Molina',
      apellidoMaterno: 'García',
      parentesco: 'Tutor',
      correo: 'jorge.molina@familias.kgm.test',
      telefono: '5553001004',
      direccion: 'Privada del Parque 4',
      matriculas: ['DEMO-ALU-006', 'DEMO-ALU-007'],
    },
  ];
  const cuentasTutorSemilla: Record<
    string,
    { email: string; password: string }
  > = {
    TOPE800101MDFRNR01: {
      email: 'patricia.perez@familias.kgm.test',
      password: 'proyectoKGM123!',
    },
    LOCA780425HDFRNR02: {
      email: 'roberto.lopez@familias.kgm.test',
      password: 'proyectoKGM123!',
    },
  };
  const tutores = new Map<string, { id: number }>();
  for (const datos of tutoresSemilla) {
    const { matriculas, ...datosTutor } = datos;
    const existente = await prisma.tutor.findUnique({
      where: {
        tutor_escuelaid_curp_key: {
          escuelaId: escuelaDesarrollo.id,
          curp: datos.curp,
        },
      },
    });
    const tutor = existente
      ? await prisma.tutor.update({
          where: { id: existente.id },
          data: { ...datosTutor, escuelaId: escuelaDesarrollo.id },
        })
      : await prisma.tutor.create({
          data: { ...datosTutor, escuelaId: escuelaDesarrollo.id },
        });
    tutores.set(datos.curp, tutor);

    for (const matricula of matriculas) {
      const alumno = alumnos.get(matricula);
      if (!alumno) throw new Error(`No se encontró al alumno ${matricula}.`);
      const relacion = await prisma.alumnoTutor.findUnique({
        where: { alumnoId_tutorId: { alumnoId: alumno.id, tutorId: tutor.id } },
      });
      const esPrincipal = matricula === 'DEMO-ALU-001'
        ? datos.curp === 'TOPE800101MDFRNR01'
        : true;
      if (relacion) {
        await prisma.alumnoTutor.update({
          where: { id: relacion.id },
          data: {
            escuelaId: escuelaDesarrollo.id,
            esPrincipal,
            parentesco: datos.parentesco,
          },
        });
      } else {
        await prisma.alumnoTutor.create({
          data: {
            escuelaId: escuelaDesarrollo.id,
            alumnoId: alumno.id,
            tutorId: tutor.id,
            esPrincipal,
            parentesco: datos.parentesco,
          },
        });
      }
    }
  }

  for (const [curp, cuenta] of Object.entries(cuentasTutorSemilla)) {
    const tutor = tutores.get(curp);
    if (!tutor) throw new Error(`No se encontró el tutor ${curp}.`);

    const correo = cuenta.email.toLowerCase();
    const password = await new PasswordService().hash(cuenta.password);
    const usuarioExistente = await prisma.usuario.findFirst({
      where: { email: { equals: correo, mode: 'insensitive' } },
      select: { id: true, rol: true },
    });

    if (usuarioExistente && usuarioExistente.rol !== 'TUTOR') {
      throw new Error(
        `El correo ${correo} ya está vinculado a un usuario ${usuarioExistente.rol}; no se modificó.`,
      );
    }

    const usuario = usuarioExistente
      ? await prisma.usuario.update({
          where: { id: usuarioExistente.id },
          data: {
            escuelaId: escuelaDesarrollo.id,
            email: correo,
            password,
            rol: 'TUTOR',
          },
        })
      : await prisma.usuario.create({
          data: {
            escuelaId: escuelaDesarrollo.id,
            email: correo,
            password,
            rol: 'TUTOR',
          },
        });

    await prisma.tutor.update({
      where: { id: tutor.id },
      data: { usuarioId: usuario.id },
    });
  }

  const cicloActual = ciclos.get('2026-2027');
  const cicloAnterior = ciclos.get('2025-2026');
  if (!cicloActual || !cicloAnterior) {
    throw new Error('No se pudieron preparar los ciclos escolares.');
  }

  const fechaCreacionCicloAnterior = new Date('2025-08-25T12:00:00.000Z');
  const inscripcionesActuales = new Map<number, string>();
  await prisma.alumnoGrupo.updateMany({
    where: {
      escuelaId: escuelaDesarrollo.id,
      alumnoId: { in: [...alumnos.values()].map((alumno) => alumno.id) },
      activo: true,
    },
    data: { activo: false },
  });

  for (const [matricula, datosAlumno] of alumnos) {
    const grupo = grupos.get(datosAlumno.grupo);
    if (!grupo) throw new Error(`No se encontró el grupo ${datosAlumno.grupo}.`);
    const existente = await prisma.alumnoGrupo.findUnique({
      where: {
        alumnoId_cicloId: { alumnoId: datosAlumno.id, cicloId: cicloActual.id },
      },
    });
    const inscripcion = existente
      ? await prisma.alumnoGrupo.update({
          where: { id: existente.id },
          data: {
            escuelaId: escuelaDesarrollo.id,
            grupoId: grupo.id,
            activo: true,
            turno: 'Matutino',
            fechaIngreso: fecha('2026-08-24'),
            observaciones: 'Inscripción de datos de desarrollo.',
          },
        })
      : await prisma.alumnoGrupo.create({
          data: {
            escuelaId: escuelaDesarrollo.id,
            alumnoId: datosAlumno.id,
            grupoId: grupo.id,
            cicloId: cicloActual.id,
            activo: true,
            turno: 'Matutino',
            fechaIngreso: fecha('2026-08-24'),
            observaciones: 'Inscripción de datos de desarrollo.',
          },
        });
    inscripcionesActuales.set(inscripcion.alumnoId, datosAlumno.grupo);
  }

  for (const matricula of ['DEMO-ALU-001', 'DEMO-ALU-002']) {
    const alumno = alumnos.get(matricula);
    const grupo = grupos.get('1ro-A');
    if (!alumno || !grupo) {
      throw new Error('Faltan datos para la inscripción del ciclo anterior.');
    }
    const existente = await prisma.alumnoGrupo.findUnique({
      where: {
        alumnoId_cicloId: { alumnoId: alumno.id, cicloId: cicloAnterior.id },
      },
    });
    if (existente) {
      await prisma.alumnoGrupo.update({
        where: { id: existente.id },
        data: {
          escuelaId: escuelaDesarrollo.id,
          grupoId: grupo.id,
          activo: false,
          createdAt: fechaCreacionCicloAnterior,
        },
      });
    } else {
      await prisma.alumnoGrupo.create({
        data: {
          escuelaId: escuelaDesarrollo.id,
          alumnoId: alumno.id,
          grupoId: grupo.id,
          cicloId: cicloAnterior.id,
          activo: false,
          turno: 'Matutino',
          fechaIngreso: fecha('2025-08-25'),
          createdAt: fechaCreacionCicloAnterior,
        },
      });
    }
  }

  const asignaciones = new Map<string, { id: number }>();
  const asignacionesSemilla = [
    { grupo: '1ro-A', materia: 'Español', docente: 'GODE900101HDFRPN01' },
    { grupo: '1ro-A', materia: 'Matemáticas', docente: 'MATT850215HDFRPN02' },
    { grupo: '1ro-A', materia: 'Ciencias Naturales', docente: 'TORS820310MDFRPN03' },
    { grupo: '1ro-B', materia: 'Español', docente: 'GODE900101HDFRPN01' },
    { grupo: '1ro-B', materia: 'Matemáticas', docente: 'MATT850215HDFRPN02' },
    { grupo: '1ro-B', materia: 'Ciencias Naturales', docente: 'TORS820310MDFRPN03' },
    { grupo: '2do-A', materia: 'Español', docente: 'GODE900101HDFRPN01' },
    { grupo: '2do-A', materia: 'Matemáticas', docente: 'MATT850215HDFRPN02' },
    { grupo: '2do-A', materia: 'Ciencias Naturales', docente: 'RUGM840522HDFRPN04' },
    { grupo: '2do-B', materia: 'Español', docente: 'GODE900101HDFRPN01' },
    { grupo: '2do-B', materia: 'Matemáticas', docente: 'MATT850215HDFRPN02' },
    { grupo: '2do-B', materia: 'Ciencias Naturales', docente: 'RUGM840522HDFRPN04' },
  ];

  for (const datos of asignacionesSemilla) {
    const grupo = grupos.get(datos.grupo);
    const docente = docentes.get(datos.docente);
    const materia = materiasPorClave.get(
      `${datos.grupo.split('-')[0]}:${datos.materia}`,
    );
    if (!grupo || !docente || !materia) {
      throw new Error(`No se pudieron preparar los datos de ${datos.grupo}.`);
    }

    const existente = await prisma.asignacionAcademica.findFirst({
      where: {
        escuelaId: escuelaDesarrollo.id,
        cicloId: cicloActual.id,
        grupoId: grupo.id,
        materiaId: materia.id,
      },
    });
    const asignacion = existente
      ? await prisma.asignacionAcademica.update({
          where: { id: existente.id },
          data: { docenteId: docente.id, activo: true },
        })
      : await prisma.asignacionAcademica.create({
          data: {
            escuelaId: escuelaDesarrollo.id,
            cicloId: cicloActual.id,
            grupoId: grupo.id,
            materiaId: materia.id,
            docenteId: docente.id,
            activo: true,
          },
        });
    await prisma.periodoEvaluacion.createMany({
      data: Array.from({ length: materia.numeroPeriodos }, (_, indice) => ({
        escuelaId: escuelaDesarrollo.id,
        asignacionAcademicaId: asignacion.id,
        numero: indice + 1,
      })),
      skipDuplicates: true,
    });
    asignaciones.set(`${datos.grupo}:${datos.materia}`, asignacion);
  }

  const notasPorAlumno = [
    [9, 8.5, 9.5],
    [7.5, 8, 8.5],
    [6, 6.5, 7],
    [5.5, 6, 5],
    [8, 7.5, 8.5],
    [5, 5.5, 6],
    [9.5, 9, 8.5],
    [7, 7.5, 7],
  ];
  let indiceAlumno = 0;
  for (const [matricula, alumno] of alumnos) {
    const grupoNombre = inscripcionesActuales.get(alumno.id);
    if (!grupoNombre) throw new Error(`No se encontró inscripción para ${matricula}.`);
    const grupo = grupos.get(grupoNombre);
    if (!grupo) throw new Error(`No se encontró el grupo ${grupoNombre}.`);
    const materias = materiasPorGrado.get(grupoNombre.split('-')[0]) ?? [];

    for (const [indiceMateria, materia] of materias.entries()) {
      const nombreMateria = nombresMaterias[indiceMateria];
      const asignacion = asignaciones.get(`${grupoNombre}:${nombreMateria}`);
      if (!asignacion) continue;

      for (const indicePeriodo of Array.from(
        { length: materia.numeroPeriodos },
        (_, indice) => indice,
      )) {
        const periodo = `Periodo ${indicePeriodo + 1}`;
        const valores = notasPorAlumno[indiceAlumno % notasPorAlumno.length];
        const nota = valores[indiceMateria] - (indicePeriodo === 0 ? 0 : 0.25);
        await prisma.calificacion.upsert({
          where: {
            asignacionAcademicaId_alumnoId_periodo: {
              asignacionAcademicaId: asignacion.id,
              alumnoId: alumno.id,
              periodo,
            },
          },
          update: {
            escuelaId: escuelaDesarrollo.id,
            valor: nota,
          },
          create: {
            escuelaId: escuelaDesarrollo.id,
            asignacionAcademicaId: asignacion.id,
            alumnoId: alumno.id,
            periodo,
            valor: nota,
          },
        });
      }
    }

    const expediente = await prisma.expedienteAcademico.findUnique({
      where: { alumnoId: alumno.id },
    });
    if (expediente) {
      await prisma.expedienteAcademico.update({
        where: { id: expediente.id },
        data: { escuelaId: escuelaDesarrollo.id },
      });
    } else {
      await prisma.expedienteAcademico.create({
        data: { escuelaId: escuelaDesarrollo.id, alumnoId: alumno.id },
      });
    }
    indiceAlumno += 1;
  }

  const reportesSemilla = [
    {
      matricula: 'DEMO-ALU-001',
      tipo: 'Conducta',
      asunto: 'Interrupción reiterada en clase',
      descripcion:
        'Se registra interrupción constante durante la sesión y falta de atención a las indicaciones del docente.',
      estado: 'En seguimiento',
      fecha: fecha('2026-09-18'),
      docenteCurp: 'GODE900101HDFRPN01',
    },
    {
      matricula: 'DEMO-ALU-001',
      tipo: 'Administrativo',
      asunto: 'Documentación pendiente de entrega',
      descripcion:
        'Falta entregar copia de comprobante de domicilio en el expediente del alumno.',
      estado: 'Resuelto',
      fecha: fecha('2026-10-02'),
      docenteCurp: null,
    },
    {
      matricula: 'DEMO-ALU-002',
      tipo: 'Conducta',
      asunto: 'Conflicto con un compañero',
      descripcion:
        'Se atendió un desacuerdo con un compañero durante el receso; se aplicó diálogo restaurativo.',
      estado: 'Cerrado',
      fecha: fecha('2026-10-20'),
      docenteCurp: 'MATT850215HDFRPN02',
    },
    {
      matricula: 'DEMO-ALU-002',
      tipo: 'Conducta',
      asunto: 'Uso de dispositivo durante clase',
      descripcion:
        'El alumno utilizó el teléfono móvil sin autorización durante la clase de Ciencias Naturales.',
      estado: 'En seguimiento',
      fecha: fecha('2026-11-05'),
      docenteCurp: 'TORS820310MDFRPN03',
    },
  ];

  for (const datos of reportesSemilla) {
    const alumno = alumnos.get(datos.matricula);
    if (!alumno) {
      throw new Error(`No se encontró el alumno ${datos.matricula}.`);
    }
    const docente = datos.docenteCurp
      ? docentes.get(datos.docenteCurp)
      : null;
    if (datos.docenteCurp && !docente) {
      throw new Error(`No se encontró el docente ${datos.docenteCurp}.`);
    }

    const existente = await prisma.reporteAlumno.findFirst({
      where: {
        escuelaId: escuelaDesarrollo.id,
        alumnoId: alumno.id,
        cicloId: cicloActual.id,
        asunto: datos.asunto,
      },
      select: { id: true },
    });
    const data = {
      escuelaId: escuelaDesarrollo.id,
      alumnoId: alumno.id,
      cicloId: cicloActual.id,
      docenteId: docente?.id ?? null,
      tipo: datos.tipo,
      asunto: datos.asunto,
      descripcion: datos.descripcion,
      estado: datos.estado,
      fecha: datos.fecha,
    };

    if (existente) {
      await prisma.reporteAlumno.update({
        where: { id: existente.id },
        data,
      });
    } else {
      await prisma.reporteAlumno.create({ data });
    }
  }

  const correoAdministrador = administradorSemilla.email.toLocaleLowerCase();
  const passwordAdministrador = await new PasswordService().hash(
    administradorSemilla.password,
  );

  await prisma.$transaction(async (tx) => {
    const usuarioAdministrador = await tx.usuario.findFirst({
      where: {
        email: { equals: correoAdministrador, mode: 'insensitive' },
      },
      include: { administrador: true },
    });

    if (
      usuarioAdministrador &&
      usuarioAdministrador.escuelaId !== escuelaDesarrollo.id
    ) {
      throw new Error(
        `El correo ${correoAdministrador} ya pertenece a otra escuela; no se modificó.`,
      );
    }
    if (
      usuarioAdministrador &&
      usuarioAdministrador.rol !== 'ADMINISTRADOR'
    ) {
      throw new Error(
        `El correo ${correoAdministrador} ya está vinculado a un usuario ${usuarioAdministrador.rol}; no se modificó.`,
      );
    }

    const usuario = usuarioAdministrador
      ? await tx.usuario.update({
          where: { id: usuarioAdministrador.id },
          data: {
            email: correoAdministrador,
            password: passwordAdministrador,
            rol: 'ADMINISTRADOR',
          },
        })
      : await tx.usuario.create({
          data: {
            escuelaId: escuelaDesarrollo.id,
            email: correoAdministrador,
            password: passwordAdministrador,
            rol: 'ADMINISTRADOR',
          },
        });

    if (usuarioAdministrador?.administrador) {
      await tx.administrador.update({
        where: { id: usuarioAdministrador.administrador.id },
        data: {
          escuelaId: escuelaDesarrollo.id,
          nombre: administradorSemilla.nombre,
        },
      });
    } else {
      await tx.administrador.create({
        data: {
          escuelaId: escuelaDesarrollo.id,
          usuarioId: usuario.id,
          nombre: administradorSemilla.nombre,
        },
      });
    }
  });

  console.log(`Seed de desarrollo completada para escuela ${escuelaDesarrollo.id}.`);
  console.log(`Administrador de demostración listo: ${correoAdministrador}.`);
  console.log(
    `Cuentas de tutor: ${Object.keys(cuentasTutorSemilla).length} (contraseña ${cuentasTutorSemilla.TOPE800101MDFRNR01.password}).`,
  );
  console.log(
    `${docentes.size} docentes, ${alumnos.size} alumnos, ${tutores.size} tutores, ` +
      `${grados.size} grados, ${grupos.size} grupos, ${ciclos.size} ciclos, ` +
      `${asignaciones.size} asignaciones académicas y ${reportesSemilla.length} reportes preparados.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Error al ejecutar la seed de desarrollo:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
