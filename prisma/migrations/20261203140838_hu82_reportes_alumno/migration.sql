-- CreateTable
CREATE TABLE "reportealumno" (
    "id" SERIAL NOT NULL,
    "escuelaid" INTEGER NOT NULL,
    "alumnoid" INTEGER NOT NULL,
    "cicloid" INTEGER NOT NULL,
    "docenteid" INTEGER,
    "tipo" VARCHAR(50) NOT NULL,
    "asunto" VARCHAR(255) NOT NULL,
    "descripcion" TEXT NOT NULL,
    "estado" VARCHAR(50) NOT NULL,
    "fecha" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reportealumno_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reportealumno_escuelaid_alumnoid_cicloid_fecha_idx" ON "reportealumno"("escuelaid", "alumnoid", "cicloid", "fecha");

-- AddForeignKey
ALTER TABLE "reportealumno" ADD CONSTRAINT "reportealumno_escuelaid_fkey" FOREIGN KEY ("escuelaid") REFERENCES "escuela"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reportealumno" ADD CONSTRAINT "reportealumno_alumnoid_fkey" FOREIGN KEY ("alumnoid") REFERENCES "alumno"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reportealumno" ADD CONSTRAINT "reportealumno_cicloid_fkey" FOREIGN KEY ("cicloid") REFERENCES "cicloescolar"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reportealumno" ADD CONSTRAINT "reportealumno_docenteid_fkey" FOREIGN KEY ("docenteid") REFERENCES "docente"("id") ON DELETE SET NULL ON UPDATE NO ACTION;


ALTER TABLE public.reportealumno ENABLE ROW LEVEL SECURITY;
