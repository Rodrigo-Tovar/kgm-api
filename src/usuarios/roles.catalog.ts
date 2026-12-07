import type { RolUsuario } from '../auth/auth.types';

export type RolCatalogo = {
  id: RolUsuario;
  nombre: string;
  descripcion: string;
};

export const CATALOGO_ROLES: RolCatalogo[] = [
  {
    id: 'ADMINISTRADOR',
    nombre: 'Administrador escolar',
    descripcion: 'Gestiona usuarios, configuración y procesos administrativos de la escuela.',
  },
  {
    id: 'DOCENTE',
    nombre: 'Docente',
    descripcion: 'Accede a funciones académicas y a los recursos que tenga asignados.',
  },
  {
    id: 'TUTOR',
    nombre: 'Padre / Tutor',
    descripcion: 'Consulta únicamente la información de los alumnos vinculados a su cuenta.',
  },
];
