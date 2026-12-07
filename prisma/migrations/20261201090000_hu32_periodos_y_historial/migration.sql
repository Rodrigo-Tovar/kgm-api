ALTER TABLE "materia"
ADD COLUMN "numeroperiodos" INTEGER NOT NULL DEFAULT 2;

ALTER TABLE "materia"
ADD CONSTRAINT "materia_numeroperiodos_check"
CHECK ("numeroperiodos" BETWEEN 1 AND 12);

UPDATE "calificacion"
SET "periodo" = regexp_replace(
  "periodo",
  '^(Bimestre|Periodo)[[:space:]]*([0-9]+)$',
  'Periodo \2',
  'i'
)
WHERE "periodo" ~* '^(Bimestre|Periodo)[[:space:]]*[0-9]+$';

ALTER TABLE "calificacion"
ADD COLUMN "observaciones" TEXT;

CREATE TABLE "periodoevaluacion" (
  "id" SERIAL NOT NULL,
  "escuelaid" INTEGER NOT NULL,
  "asignacionacademicaid" INTEGER NOT NULL,
  "numero" INTEGER NOT NULL,
  "abierto" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "periodoevaluacion_pkey" PRIMARY KEY ("id")
);

INSERT INTO "periodoevaluacion" (
  "escuelaid",
  "asignacionacademicaid",
  "numero",
  "abierto"
)
SELECT
  asignacion."escuelaid",
  asignacion."id",
  serie.numero,
  false
FROM "asignacionacademica" AS asignacion
JOIN "materia" AS materia ON materia."id" = asignacion."materiaid"
CROSS JOIN LATERAL generate_series(1, materia."numeroperiodos") AS serie(numero);

CREATE TABLE "historialcalificacion" (
  "id" SERIAL NOT NULL,
  "escuelaid" INTEGER NOT NULL,
  "asignacionacademicaid" INTEGER NOT NULL,
  "alumnoid" INTEGER NOT NULL,
  "periodo" VARCHAR(50) NOT NULL,
  "valoranterior" DECIMAL(4, 2),
  "valornuevo" DECIMAL(4, 2),
  "observacionesanteriores" TEXT,
  "observacionesnuevas" TEXT,
  "actorusuarioid" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "historialcalificacion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "periodoevaluacion_asignacionacademicaid_numero_key"
ON "periodoevaluacion"("asignacionacademicaid", "numero");

CREATE INDEX "periodoevaluacion_escuelaid_asignacionacademicaid_idx"
ON "periodoevaluacion"("escuelaid", "asignacionacademicaid");

CREATE INDEX "historialcalificacion_asignacion_alumno_periodo_created_idx"
ON "historialcalificacion"(
  "asignacionacademicaid",
  "alumnoid",
  "periodo",
  "created_at"
);

ALTER TABLE "periodoevaluacion"
ADD CONSTRAINT "periodoevaluacion_escuelaid_fkey"
FOREIGN KEY ("escuelaid") REFERENCES "escuela"("id")
ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "periodoevaluacion"
ADD CONSTRAINT "periodoevaluacion_asignacionacademicaid_fkey"
FOREIGN KEY ("asignacionacademicaid") REFERENCES "asignacionacademica"("id")
ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "periodoevaluacion"
ADD CONSTRAINT "periodoevaluacion_numero_check"
CHECK ("numero" BETWEEN 1 AND 12);

ALTER TABLE "historialcalificacion"
ADD CONSTRAINT "historialcalificacion_escuelaid_fkey"
FOREIGN KEY ("escuelaid") REFERENCES "escuela"("id")
ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "historialcalificacion"
ADD CONSTRAINT "historialcalificacion_asignacionacademicaid_fkey"
FOREIGN KEY ("asignacionacademicaid") REFERENCES "asignacionacademica"("id")
ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "historialcalificacion"
ADD CONSTRAINT "historialcalificacion_alumnoid_fkey"
FOREIGN KEY ("alumnoid") REFERENCES "alumno"("id")
ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "historialcalificacion"
ADD CONSTRAINT "historialcalificacion_actorusuarioid_fkey"
FOREIGN KEY ("actorusuarioid") REFERENCES "usuario"("id")
ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "historialcalificacion"
ADD CONSTRAINT "historialcalificacion_valores_check"
CHECK (
  ("valoranterior" IS NULL OR "valoranterior" BETWEEN 0 AND 10)
  AND ("valornuevo" IS NULL OR "valornuevo" BETWEEN 0 AND 10)
);
