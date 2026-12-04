# kgm-api

API del sistema de expediente estudiantil KGM, construida con **NestJS 12**, **Prisma 7** y **PostgreSQL 16**.

## Requisitos

- Node.js 22 o superior
- Docker Desktop (para la base de datos y el stack completo)

## Variables de entorno

Crea un archivo `.env` local y mantenlo fuera de Git. Puedes partir de `.env.example`.

| Variable | Descripción | Valor por defecto |
| --- | --- | --- |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | Credenciales de PostgreSQL | `kgm` / `kgm` / `kgm` |
| `POSTGRES_PORT` | Puerto del host para PostgreSQL | `5432` |
| `API_PORT` | Puerto del host para la API | `3000` |
| `APP_PORT` | Puerto del host para el frontend `kgm-app` | `5173` |
| `TUTORES_APP_PORT` | Puerto del host para el frontend `kgm-app-tutores` | `5174` |
| `ADMINER_PORT` | Puerto del host para Adminer | `8081` |
| `ESCUELA_ID` | Escuela usada por los módulos heredados que aún no tienen autenticación | `1` |
| `PORT` | Puerto interno de NestJS (solo ejecución local) | `3000` |
| `DATABASE_URL` | Cadena de conexión de Prisma (solo ejecución local) | `postgresql://kgm:kgm@localhost:5432/kgm?schema=public` |
| `JWT_SECRET` | Secreto aleatorio de al menos 32 bytes para firmar los access tokens | Obligatorio |
| `JWT_REFRESH_SECRET` | Secreto aleatorio de al menos 32 bytes, distinto de `JWT_SECRET`, para firmar los refresh tokens | Obligatorio |
| `ACCESS_TOKEN_TTL` | Duración del access token en segundos | `900` |
| `REFRESH_TOKEN_TTL` | Duración del refresh token y de su cookie en segundos | `604800` |
| `REFRESH_COOKIE_NAME` | Nombre base de las cookies HttpOnly de refresh; los portales oficiales agregan `_admin` o `_tutores` | `kgm_refresh` |
| `COOKIE_SECURE` | Marca la cookie como `Secure` | `true` cuando `NODE_ENV=production` |
| `COOKIE_SAME_SITE` | Política SameSite de la cookie (`lax`, `strict` o `none`) | `lax` |
| `COOKIE_DOMAIN` | Dominio opcional de la cookie | Vacío |
| `ADMIN_BOOTSTRAP_SECRET` | Secreto temporal de al menos 32 bytes para aprovisionar el primer administrador de una escuela | Obligatorio solo durante el bootstrap |
| `CORS_ORIGINS` | Orígenes web permitidos, separados por coma | En desarrollo: `http://localhost:5173,http://localhost:5174`; en producción: configurar explícitamente |
| `NODE_ENV` | Entorno de ejecución | En producción debe ser `production` |

> Si el puerto `5432` ya está ocupado por un PostgreSQL local, define `POSTGRES_PORT=5433` y ajusta `DATABASE_URL` al mismo puerto.

Genera secretos distintos para cada instalación; no reutilices valores de ejemplo ni los incluyas en Git:

```powershell
$bytes = New-Object byte[] 48
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```

Guarda una salida como `JWT_SECRET`, otra como `JWT_REFRESH_SECRET` (deben ser distintas) y otra como `ADMIN_BOOTSTRAP_SECRET` en el gestor de secretos del despliegue (o en `.env` local, ignorado por Git). La API no inicia si falta alguno de los dos secretos JWT o si miden menos de 32 bytes.

## Stack completo en Docker

```bash
docker compose up -d --build
```

| Servicio | URL |
| --- | --- |
| API | http://localhost:3000 |
| Healthcheck | http://localhost:3000/health |
| Adminer | http://localhost:8081 |
| Frontend (`kgm-app`) | http://localhost:5173 |
| Portal de tutores (`kgm-app-tutores`) | http://localhost:5174 |

En Adminer usa: sistema `PostgreSQL`, servidor `db`, usuario `kgm`, contraseña `kgm`, base `kgm`.

Las migraciones de Prisma se aplican automáticamente al iniciar el servicio `api`. Para recrear la base desde cero:

```bash
docker compose down -v
docker compose up -d --build
```

> `docker compose down -v` elimina permanentemente los datos de la base y las fotos locales. No lo uses para aplicar cambios de esquema.

### Autenticación, sesiones y alta de usuarios

La API ofrece estos endpoints:

- `POST /auth/login`: acepta `email` y `password`; devuelve un access token de 15 minutos y establece el refresh token en una cookie HttpOnly.
- `POST /auth/refresh`: usa la cookie del refresh token y devuelve un access token nuevo. No rota el refresh ni lo expone en el cuerpo.
- `POST /auth/logout`: borra la cookie e incrementa `tokenVersion`, revocando todas las sesiones del usuario. Responde `204`.
- Los portales web envían `X-KGM-Portal: admin` o `X-KGM-Portal: tutores` en las tres rutas de sesión para mantener cookies de refresh independientes.
- `POST /auth/register`: requiere sesión de administrador; recibe JSON con `rol` (`DOCENTE` o `TUTOR`), `perfilId` y `password`. La escuela se toma del token y el correo del perfil.
- `GET /usuarios/opciones?rol=DOCENTE|TUTOR`: requiere `Authorization: Bearer <token>` de un administrador. Devuelve únicamente perfiles de la misma escuela, activos (para docentes), con correo y todavía sin usuario vinculado.
- `POST /usuarios`: requiere sesión de administrador. Para `ADMINISTRADOR`, recibe multipart con `rol`, `nombre`, `email`, `telefono`, `password` y una foto opcional. Para `DOCENTE` y `TUTOR` se mantiene por compatibilidad, aunque el frontend usa `/auth/register`.
- `POST /auth/bootstrap-admin`: ruta operativa, protegida por `x-admin-bootstrap-secret`, para crear el primer administrador de una escuela. Solo funciona cuando esa escuela todavía no tiene un usuario con rol de administrador.

**Access y refresh:** el access token viaja en `Authorization: Bearer` y dura `ACCESS_TOKEN_TTL` (15 minutos por defecto). El refresh dura `REFRESH_TOKEN_TTL` (7 días por defecto) y se guarda en una cookie HttpOnly con `Path=/auth` y `SameSite=Lax`. Con `X-KGM-Portal: admin` se usa `kgm_refresh_admin`; con `X-KGM-Portal: tutores`, `kgm_refresh_tutores` (ambos nombres usan `REFRESH_COOKIE_NAME` como prefijo). Las cookies independientes permiten mantener sesiones simultáneas en ambos portales incluso cuando se sirven desde `localhost` o comparten el host de la API. Sin ese encabezado se conserva el nombre base por compatibilidad. El refresh nunca se devuelve en el body y no se rota: es válido hasta expirar o hasta un logout/revocación.

**Revocación:** `Usuario.tokenVersion` (columna `tokenversion`) se incluye en el access y el refresh. El `JwtAuthGuard` lo compara contra la base de datos en cada request protegido; si no coincide, responde `401` de inmediato. El logout incrementa `tokenVersion` y por eso cierra todas las sesiones del usuario. Los access tokens emitidos antes de este cambio, sin `tokenVersion`, quedan inválidos y requieren iniciar sesión de nuevo.

**Cookie y CORS:** el backend habilita `credentials: true` y permite el encabezado `X-KGM-Portal`; el frontend debe usar `fetch(..., { credentials: 'include' })`. En producción configura `COOKIE_SECURE=true` y `COOKIE_SAME_SITE` según el despliegue. Si el front y la API son cross-site reales, usa `SameSite=None` con HTTPS y añade validación de `Origin` o CSRF.

El bootstrap **no se hace desde el navegador**. Configura temporalmente `ADMIN_BOOTSTRAP_SECRET` en el servidor y envía la solicitud desde un entorno confiable; no guardes el secreto en el front, en scripts versionados ni en el historial del shell. Por ejemplo, desde PowerShell, usa `Read-Host -AsSecureString` para pedir el secreto y la contraseña inicial, forma un objeto JSON en memoria y llama `Invoke-RestMethod` a `http://localhost:3000/auth/bootstrap-admin` con `x-admin-bootstrap-secret`. El cuerpo requiere `escuelaId`, `nombre`, `email` y `password`. Al terminar, quita `ADMIN_BOOTSTRAP_SECRET` del despliegue y reinicia la API. El administrador recién creado inicia sesión en **Usuarios > Creación de usuarios**.

Las contraseñas nuevas deben tener entre 12 y 128 caracteres; la API las guarda con scrypt y nunca las devuelve. El correo se normaliza a minúsculas y un índice único insensible a mayúsculas impide duplicados globales, incluso en solicitudes concurrentes. La vinculación del usuario con el docente/tutor ocurre en la misma transacción; si el perfil ya tiene acceso, el alta se rechaza sin duplicarlo. Las fotos de administradores se validan por tipo/contenido y se guardan en el volumen persistente de uploads.

En producción, configura `CORS_ORIGINS` con el origen HTTPS exacto del front, `NODE_ENV=production`, HTTPS en el proxy/ingress y limitación de solicitudes para login/refresh/bootstrap en el ingress. El bootstrap es una operación excepcional: no mantengas su secreto configurado después de aprovisionar al administrador.

**Alcance de permisos:** `/usuarios` y `/auth/register` exigen JWT y rol `ADMINISTRADOR`, y la escuela se obtiene del token, nunca de un ID enviado por el navegador. Los demás módulos heredados de la API aún no tienen guards de autenticación; esta implementación no debe interpretarse como una autorización global de toda la plataforma. Antes de abrir esos módulos con datos reales, habrá que proteger sus endpoints con las políticas de cada rol.

### Portal de tutores (HU-7.1)

El portal de tutores es un frontend independiente que usa la misma API y la misma base de datos. El stack Docker local agrega `app-tutores` en `http://localhost:5174`; no crea otra API ni otra base de datos. Para levantar todo:

```bash
docker compose up -d --build
```

La API expone para cuentas `TUTOR`:

- `GET /tutores/me/alumnos`: lista solo estudiantes relacionados con el perfil tutor autenticado.
- `GET /tutores/me/alumnos/:alumnoId`: devuelve el detalle solo si ese estudiante está vinculado a ese tutor.
- `GET /tutores/me/alumnos/:alumnoId/calificaciones/opciones`: devuelve los ciclos inscritos del alumno y los periodos configurados para cada uno.
- `GET /tutores/me/alumnos/:alumnoId/calificaciones?cicloId=<id>&numeroPeriodo=<1-12>`: devuelve en solo lectura el contexto académico, las materias, la calificación del periodo, los promedios y los estados del alumno.

Todas las rutas obtienen `usuarioId` y `escuelaId` del access token; no aceptan esos alcances desde el cliente. Cada consulta de calificaciones vuelve a validar la relación `AlumnoTutor` y la inscripción del alumno en el ciclo solicitado. Los endpoints administrativos existentes de `/tutores`, `/calificaciones` y `/reportes` conservan sus roles actuales. Para probar el portal, el perfil tutor debe tener usuario vinculado y al menos una relación `AlumnoTutor`.

El portal usa `POST /auth/login`, `/auth/refresh` y `/auth/logout` con `X-KGM-Portal: tutores`. Mantiene el access token en memoria y su cookie de renovación HttpOnly separada de la del portal administrativo con `credentials: include`. Configura `VITE_API_URL=http://localhost:3000` localmente en el portal de tutores. En Vercel define `VITE_API_URL` como variable pública de compilación con la URL HTTPS real del API; no agregues secretos JWT ni credenciales de base de datos a variables `VITE_*`.

En Vercel despliega cada repositorio como proyecto independiente y define los dominios personalizados cuando estén disponibles. Una configuración recomendada usa el mismo dominio registrado, por ejemplo `admin.<dominio>`, `familias.<dominio>` y `api.<dominio>`. Aunque los dos portales tienen orígenes distintos y ambos deben aparecer exactamente en `CORS_ORIGINS`, compartir el mismo sitio HTTPS permite mantener `COOKIE_SAME_SITE=lax` y `COOKIE_SECURE=true`. Deja `COOKIE_DOMAIN` vacío salvo que se confirme una necesidad de compartir la cookie con otros subdominios.

El volumen Docker `kgm-api-uploads` ya conserva localmente las fotos servidas desde `/uploads`. Para producción con más de una instancia de API se recomienda almacenamiento de objetos (por ejemplo Azure Blob Storage o S3 compatible); el proveedor debe elegirse antes de implementar el adaptador y configurar sus credenciales en el entorno privado de la API. No guardes esas credenciales en los frontends.

### Materias y calificaciones (HU-3.2)

Al registrar una materia se debe enviar `numeroPeriodos`, un entero entre `1` y `12`. Las asignaciones académicas crean esos periodos por grupo y ciclo, inicialmente cerrados. Si se reduce el número de periodos de una materia, la API rechaza el cambio si hay notas o historial en los periodos que se quitarían.

Los endpoints de calificaciones requieren sesión JWT de `ADMINISTRADOR` o `DOCENTE`:

- `GET /calificaciones/opciones`: asignaciones y periodos visibles para el usuario autenticado.
- `GET /calificaciones/asignaciones/:asignacionId/periodos/:periodoId`: alumnos inscritos y notas actuales.
- `PUT /calificaciones/asignaciones/:asignacionId/periodos/:periodoId`: captura/actualización en lote, con validación de 0 a 10 y hasta dos decimales.
- `PATCH /calificaciones/asignaciones/:asignacionId/periodos/:periodoId/estado`: abre o cierra el periodo.
- `GET /calificaciones/asignaciones/:asignacionId/periodos/:periodoId/historial`: historial persistente con usuario y fecha.

Docentes solo pueden consultar y cambiar el estado o notas de sus propias asignaciones; administradores pueden hacerlo en cualquier asignación de su escuela. La API vuelve a validar el alcance y que el periodo esté abierto al guardar. Las notas y su historial se registran en una transacción.

## Migraciones

Las bases existentes se inicializaron con `initial_schema.sql` y no tienen historial de Prisma. Antes de desplegar una nueva migración en esa base, marca como aplicadas las migraciones que ya están representadas por el esquema actual y despliega solo las pendientes:

```bash
docker compose exec api npx prisma migrate resolve --applied 0_init
docker compose exec api npx prisma migrate resolve --applied 20261105_hu14_campos_edicion_alumno
docker compose exec api npx prisma migrate deploy
```

La migración `20261105_hu24_docentes` agrega los datos de contacto y foto de Docente y reemplaza la unicidad global de CURP por unicidad dentro de cada escuela. Sus campos nuevos son nullable para conservar compatibilidad con docentes existentes.

En una instalación nueva, `initial_schema.sql` ya crea esos campos e índices. En ese caso, también se debe marcar el esquema inicial y la migración HU-1.4 como aplicados antes de `migrate deploy`, para que Prisma no intente volver a crear las tablas.

La migración `auth_refresh_token_version` agrega `usuario.tokenversion` (`INTEGER NOT NULL DEFAULT 0`). Los usuarios existentes quedan en `0`; al desplegar, los access tokens emitidos sin ese campo dejan de ser válidos y los usuarios deben iniciar sesión de nuevo.

Los módulos heredados del frontend aún envían `ESCUELA_ID` como configuración de desarrollo. Crea una escuela de prueba en Adminer antes de registrar docentes:

```sql
INSERT INTO public.escuela (nombre, clave)
SELECT 'Escuela de desarrollo', 'DEV-001'
WHERE NOT EXISTS (
  SELECT 1 FROM public.escuela WHERE clave = 'DEV-001'
);
```

Configura `ESCUELA_ID` con el ID resultante (normalmente `1` en una base vacía). Para `/usuarios` y `/auth/register`, la escuela se toma del token autenticado y no se acepta del navegador.

Las fotos JPG, PNG y WebP de hasta 2 MB se guardan en el volumen Docker `kgm-api-uploads` y se sirven desde `/uploads`. La base guarda la ruta relativa del archivo.

## Datos de desarrollo

La seed crea o actualiza datos de demostración para la escuela `DEV-001`: ciclos, grados, grupos, materias, docentes, alumnos, tutores, inscripciones, asignaciones académicas, expedientes, calificaciones de los periodos configurados y el usuario administrador de demostración documentado más abajo. No elimina registros; al repetirla se restablece la contraseña de ese administrador para que las credenciales documentadas sigan funcionando.

Con el stack levantado y el esquema actualizado, ejecútala manualmente:

```bash
docker compose exec api npm run prisma:seed
```

También se puede usar `npx prisma db seed`. La seed es idempotente: volver a correrla actualiza sus registros identificados para desarrollo en vez de duplicarlos. No la ejecutes contra una base con datos reales; es exclusivamente para desarrollo y demostración.
Si ya tienes un volumen creado con el antiguo `initial_schema.sql`, elimínalo con `docker compose down -v` o marca las migraciones existentes como aplicadas con `npx prisma migrate resolve` antes de desplegar.

## Desarrollo local

```bash
# 1. Base de datos
docker compose up -d db

# 2. Dependencias (el postinstall genera el cliente de Prisma)
npm ci

# 3. Aplicar migraciones pendientes
npm run prisma:deploy

# 4. API con recarga en caliente
npm run start:dev
```

## Prisma

El esquema vive en `prisma/schema.prisma` y es la fuente de verdad. Los cambios se versionan como migraciones en `prisma/migrations`, que se aplican al iniciar el contenedor `api` o manualmente con `npm run prisma:deploy`. El cliente se genera en `src/generated/prisma` y no se versiona.

```bash
npm run prisma:generate   # regenera el cliente
npm run prisma:migrate    # crea y aplica una migración en desarrollo
npm run prisma:deploy     # aplica migraciones pendientes
npm run prisma:studio     # abre Prisma Studio
```

## Scripts

| Script | Descripción |
| --- | --- |
| `npm run start:dev` | API en modo watch |
| `npm run build` | Compila a `dist/` |
| `npm run start:prod` | Ejecuta `dist/main.js` |
| `npm run lint` | oxlint con tipos |
| `npm run format` | Prettier |
| `npm test` | Tests unitarios |
| `npm run test:e2e` | Tests e2e (requieren base de datos) |

## Estructura

```
src/
  app.module.ts          # módulo raíz
  main.ts                # bootstrap, CORS y ValidationPipe
  health/                # GET /health (incluye ping a la base)
  prisma/                # PrismaService y PrismaModule (global)
  auth/                  # login, refresh, logout, JWT, cookies, contraseñas y bootstrap
  usuarios/              # opciones de perfiles, alta por rol y POST /auth/register
  docentes/              # registro, consulta y actualización de docentes
  calificaciones/        # consulta, actualización, apertura y auditoría de notas
    dto/
  generated/prisma/      # cliente generado (ignorado por git)
prisma/
  schema.prisma          # modelos y fuente de verdad del esquema
  migrations/            # migraciones versionadas
```

## Notas

- Las migraciones activan RLS en las tablas, pero no hay políticas definidas. La API se conecta como dueño de las tablas (`kgm`), por lo que RLS no aplica; si se requiere aislamiento por escuela hay que añadir políticas y un rol sin privilegios de dueño.
- Las migraciones incluyen los `check` de `Calificacion.valor` y `Usuario.rol`, pero Prisma no los valida en el cliente: valida en los DTO con `class-validator`.

## Resumen de cambios: autenticación y usuarios

- Se agregó autenticación con JWT, contraseñas con scrypt y sesiones revocables mediante `tokenVersion`.
- La API emite un access token de corta duración y un refresh token en cookie HttpOnly; `POST /auth/refresh` renueva el access y `POST /auth/logout` revoca todas las sesiones.
- El alta de usuarios y la consulta de perfiles requieren un administrador autenticado; `/auth/register` vincula docentes/tutores de la misma escuela y `/usuarios` sigue creando administradores con foto.
- El frontend permite iniciar sesión, restaurar la sesión al recargar, renovar el access ante `401`, cerrar sesión de verdad y registrar usuarios.
- La migración `20261117142000_hu42_usuarios` agrega la foto de administrador y la restricción de correo única sin distinguir mayúsculas. La migración `auth_refresh_token_version` agrega `usuario.tokenversion`. Ambas se aplican automáticamente al iniciar la API.

### Cuenta local de prueba

- Nombre: Leonardo Flores Leyva
- Correo: `leonardo.flores.leyva@kgm-demo.test` (dominio reservado para pruebas; no recibe correo)
- Rol: `ADMINISTRADOR`, escuela `DEV-001` (normalmente id `1` en una base vacía)
- Contraseña: `Tigre-Planeta-23711174!`

Esta misma cuenta es la que crea o actualiza la seed en `DEV-001`, así que QA puede iniciar sesión sin pasar por el bootstrap.

### Ejecutar el proyecto local

Desde la carpeta `kgm-api`, crea o conserva un `.env` local ignorado por Git con `JWT_SECRET` y `JWT_REFRESH_SECRET` distintos, de al menos 32 bytes cada uno. Puedes partir de `.env.example`. Después levanta todo el stack:

```powershell
docker compose up -d --build
docker compose ps
Invoke-RestMethod http://localhost:3000/health
```

Abre el frontend en `http://localhost:5173`. Si necesitas datos de demostración para elegir docentes o tutores, ejecuta la seed opcional:

```powershell
docker compose exec api npm run prisma:seed
```

La seed sí crea o actualiza la cuenta local de demostración. El volumen conserva los datos al detener o reiniciar Docker; `docker compose down -v` elimina permanentemente la base y esa cuenta, pero volver a ejecutar la seed la recrea.

## HU 2.5: asignación de alumnos

Cada alumno puede tener como máximo una asignación activa, sin importar el ciclo escolar. La API responde `409 Conflict` si se intenta asignarlo de nuevo, y un índice único parcial en PostgreSQL protege también contra solicitudes simultáneas. La migración conserva las filas existentes como historial: si había varias activas, mantiene activa la más reciente y marca las anteriores como inactivas. Para volver a asignar al alumno, primero debe cerrarse su asignación activa.
