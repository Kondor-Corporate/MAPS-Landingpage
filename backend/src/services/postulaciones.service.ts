import { Prisma, type Postulacion, type PostulacionSituacion } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

const postulacionSelect = {
  id: true,
  nombreCompleto: true,
  dni: true,
  telefono: true,
  matricula: true,
  localidad: true,
  situacion: true,
  createdAt: true,
} satisfies Prisma.PostulacionSelect;

type PostulacionRow = Pick<
  Postulacion,
  'id' | 'nombreCompleto' | 'dni' | 'telefono' | 'matricula' | 'localidad' | 'situacion' | 'createdAt'
>;

export type PostulacionDto = {
  id: number;
  nombreCompleto: string;
  dni: string;
  telefono: string;
  matricula: string;
  localidad: string;
  situacion: PostulacionSituacion;
  createdAt: string;
};

function toPostulacionDto(row: PostulacionRow): PostulacionDto {
  return {
    id: row.id,
    nombreCompleto: row.nombreCompleto,
    dni: row.dni,
    telefono: row.telefono,
    matricula: row.matricula,
    localidad: row.localidad,
    situacion: row.situacion,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Gestión administrativa de postulaciones históricas. El alta pública fue
 * reemplazada por el autorregistro de productores (POST /auth/register); aquí sólo
 * se conservan la consulta y la baja de los registros existentes.
 */
export const postulacionesService = {
  /**
   * Baja física de una sola postulación, por id. No borra otras filas aunque
   * compartan DNI o matrícula. `deleteMany` evita un 500 por P2025.
   */
  async remove(id: number): Promise<void> {
    const result = await prisma.postulacion.deleteMany({ where: { id } });
    if (result.count === 0) {
      throw new AppError(404, 'Postulación no encontrada');
    }
  },

  /** Listado para consulta administrativa (lectura restringida a ADMIN/SUPERADMIN). */
  async list(): Promise<PostulacionDto[]> {
    const rows = await prisma.postulacion.findMany({
      select: postulacionSelect,
      orderBy: { id: 'desc' },
    });
    return rows.map(toPostulacionDto);
  },
};
