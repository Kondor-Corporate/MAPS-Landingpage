-- CreateEnum
CREATE TYPE "EstadoRegistro" AS ENUM ('PENDIENTE', 'APROBADO', 'RECHAZADO');

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "consented_at" TIMESTAMP(3),
ADD COLUMN     "estado_registro" "EstadoRegistro" NOT NULL DEFAULT 'APROBADO',
ADD COLUMN     "motivo_rechazo" TEXT,
ADD COLUMN     "privacy_version" TEXT,
ADD COLUMN     "revisado_en" TIMESTAMP(3),
ADD COLUMN     "revisado_por_id" INTEGER;

-- CreateIndex
CREATE INDEX "Usuario_rol_estado_registro_idx" ON "Usuario"("rol", "estado_registro");

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_revisado_por_id_fkey" FOREIGN KEY ("revisado_por_id") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
