import { Prisma, type EstadoRegistro, type Usuario } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AppError } from '../lib/errors.js';
import {
  LATITUDE_MAX,
  LATITUDE_MIN,
  LONGITUDE_MAX,
  LONGITUDE_MIN,
  normalizeCoordinates,
} from '../lib/coordinates.js';
import { geocodeAddress } from '../lib/geocode.js';
import {
  buildProductorUpdateFromAdmin,
  buildProductorUpdateFromMyProfile,
  parseEspecialidadesJson,
  toAdminProducerDto,
  toMapProducerDto,
  toProducerProfileDto,
  toPublicProducerProfileDto,
  type AdminProducerRow,
  type MapProducerRow,
  type ProductorWithRelations,
  type UpdateAdminProducerInput,
  type UpdateMyProfileInput,
} from '../lib/producerProfileMapper.js';
import { prisma } from '../lib/prisma.js';
import { REGISTRO_PRIVACY_VERSION } from '../constants/registroPrivacy.js';
import type { CreateRegistroInput } from '../validations/registro.schema.js';
import { getStorageAdapter } from '../lib/storage/index.js';
import {
  cleanupBestEffort,
  compensateUploadFailure,
} from '../lib/storageConsistency.js';
import { assertAllowedUploadContent } from '../lib/uploadContentValidation.js';

/** Biblioteca principal (misma que library.service y el seed). */
const BIBLIOTECA_ID = 1;

const usuarioListSelect = {
  id: true,
  usuario: true,
  activo: true,
  rol: true,
  createdAt: true,
  updatedAt: true,
  lastLoginAt: true,
  estadoRegistro: true,
  revisadoEn: true,
  revisadoPorId: true,
  motivoRechazo: true,
} satisfies Record<
  keyof Pick<
    Usuario,
    | 'id'
    | 'usuario'
    | 'activo'
    | 'rol'
    | 'createdAt'
    | 'updatedAt'
    | 'lastLoginAt'
    | 'estadoRegistro'
    | 'revisadoEn'
    | 'revisadoPorId'
    | 'motivoRechazo'
  >,
  true
>;

function isPrismaUniqueViolation(err: unknown): err is Prisma.PrismaClientKnownRequestError {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function slugifyBase(nombre: string, apellido: string): string {
  const raw = `${nombre}-${apellido}`
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return raw.length > 0 ? raw.slice(0, 72) : 'productor';
}

async function ensureUniqueSlug(base: string): Promise<string> {
  for (let n = 0; n < 200; n += 1) {
    const candidate = n === 0 ? base : `${base}-${randomBytes(2).toString('hex')}`;
    const exists = await prisma.productor.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  throw new AppError(500, 'No se pudo generar un slug único');
}

export type ListProducersQuery = {
  activo?: boolean;
};

const adminProducerInclude = {
  usuario: { select: usuarioListSelect },
  redesSociales: { orderBy: { orden: 'asc' as const } },
  certificaciones: { orderBy: [{ orden: 'asc' as const }, { id: 'asc' as const }] },
} satisfies Prisma.ProductorInclude;

const productorProfileInclude = {
  usuario: { select: { usuario: true, activo: true } },
  redesSociales: { orderBy: { orden: 'asc' as const } },
  certificaciones: { orderBy: [{ orden: 'asc' as const }, { id: 'asc' as const }] },
} satisfies Prisma.ProductorInclude;

async function syncRedesSociales(
  tx: Prisma.TransactionClient,
  productorId: number,
  redes?: { plataforma: string; url: string; orden?: number }[],
) {
  if (redes === undefined) return;
  await tx.redSocial.deleteMany({ where: { productorId } });
  if (redes.length > 0) {
    await tx.redSocial.createMany({
      data: redes.map((r, i) => ({
        productorId,
        plataforma: r.plataforma,
        url: r.url,
        orden: r.orden ?? i,
      })),
    });
  }
}

async function findProductorByUsuarioId(
  usuarioId: number,
): Promise<ProductorWithRelations | null> {
  return prisma.productor.findUnique({
    where: { usuarioId },
    include: productorProfileInclude,
  });
}

async function findProductorBySlugActive(
  slug: string,
): Promise<ProductorWithRelations | null> {
  // Público: sólo productores APROBADOS y activos. El estado de registro se exige
  // explícitamente (no se confía en el invariante activo⟹aprobado).
  return prisma.productor.findFirst({
    where: { slug, usuario: { activo: true, estadoRegistro: 'APROBADO' } },
    include: productorProfileInclude,
  });
}

async function addCertificacion(
  productorId: number,
  file: Express.Multer.File,
  nombre?: string,
) {
  if (!file.buffer) {
    throw new AppError(400, 'Archivo PDF requerido');
  }

  const detectedMime = assertAllowedUploadContent(file.buffer, 'certificacion');

  const storage = getStorageAdapter();
  const uploaded = await storage.uploadCertificacion({
    buffer: file.buffer,
    mimeType: detectedMime,
    productorId,
  });

  try {
    const count = await prisma.certificacion.count({ where: { productorId } });
    const cert = await prisma.certificacion.create({
      data: {
        productorId,
        nombre: nombre?.trim() || file.originalname || 'Certificación',
        archivoUrl: uploaded.url,
        tamanoBytes: uploaded.tamanoBytes,
        mimeType: uploaded.mimeType,
        orden: count,
      },
    });

    return {
      id: cert.id,
      nombre: cert.nombre,
      archivoUrl: cert.archivoUrl,
      tamanoBytes: cert.tamanoBytes,
      mimeType: cert.mimeType,
    };
  } catch (error) {
    await compensateUploadFailure({
      category: 'certificaciones',
      resourceId: productorId,
      cleanup: () => storage.deleteCertificacion(uploaded.url),
    });
    throw error;
  }
}

async function removeCertificacion(productorId: number, certId: number) {
  const cert = await prisma.certificacion.findFirst({
    where: { id: certId, productorId },
  });
  if (!cert) {
    throw new AppError(404, 'Certificación no encontrada');
  }

  const storage = getStorageAdapter();
  await prisma.certificacion.delete({ where: { id: cert.id } });
  await cleanupBestEffort({
    operation: 'cleanup_after_db_delete',
    category: 'certificaciones',
    resourceId: cert.id,
    cleanup: () => storage.deleteCertificacion(cert.archivoUrl),
  });
}

async function replaceFoto(
  productorId: number,
  currentFotoUrl: string | null,
  file: Express.Multer.File,
): Promise<string> {
  if (!file.buffer) {
    throw new AppError(400, 'Imagen requerida');
  }

  const detectedMime = assertAllowedUploadContent(file.buffer, 'foto');

  const storage = getStorageAdapter();
  const uploaded = await storage.uploadFoto({
    buffer: file.buffer,
    mimeType: detectedMime,
    productorId,
  });

  try {
    await prisma.productor.update({
      where: { id: productorId },
      data: { foto: uploaded.url },
    });
  } catch (error) {
    await compensateUploadFailure({
      category: 'fotos',
      resourceId: productorId,
      cleanup: () => storage.deleteFoto(uploaded.url),
    });
    throw error;
  }

  if (currentFotoUrl) {
    await cleanupBestEffort({
      operation: 'cleanup_after_db_replace',
      category: 'fotos',
      resourceId: productorId,
      cleanup: () => storage.deleteFoto(currentFotoUrl),
    });
  }

  return uploaded.url;
}

function hasManualCoordinates(input: { latitud?: number; longitud?: number }) {
  return input.latitud !== undefined && input.longitud !== undefined;
}

async function resolveCoordinates(direccion: string): Promise<{ latitud: number; longitud: number }> {
  const trimmed = direccion.trim();
  if (trimmed.length < 5) {
    throw new AppError(400, 'La dirección es demasiado corta');
  }
  const coords = await geocodeAddress(trimmed);
  if (!coords) {
    throw new AppError(400, 'No se pudo ubicar la dirección. Verificá el texto e intentá de nuevo.');
  }
  return coords;
}

async function resolveFinalLocation(input: {
  ciudad?: string;
  direccion?: string;
  latitud?: number;
  longitud?: number;
}): Promise<{
  ciudad?: string;
  direccion?: string;
  latitud?: number;
  longitud?: number;
}> {
  const ciudadTrimmed = input.ciudad?.trim();
  const direccionTrimmed = input.direccion?.trim();
  const text = direccionTrimmed || ciudadTrimmed;

  if (hasManualCoordinates(input)) {
    const coordinates = normalizeCoordinates(input.latitud, input.longitud);
    if (coordinates === null) {
      throw new AppError(400, 'Las coordenadas están fuera de rango');
    }

    return {
      ...(text !== undefined ? { ciudad: ciudadTrimmed ?? text } : {}),
      ...(text !== undefined ? { direccion: text } : {}),
      latitud: coordinates.latitud,
      longitud: coordinates.longitud,
    };
  }

  if (input.latitud !== undefined || input.longitud !== undefined) {
    throw new AppError(400, 'Latitud y longitud deben enviarse juntas');
  }

  if (text !== undefined) {
    const coords = await resolveCoordinates(text);
    return {
      ciudad: ciudadTrimmed ?? text,
      direccion: text,
      latitud: coords.latitud,
      longitud: coords.longitud,
    };
  }

  return {};
}

/**
 * Las especialidades nuevas deben ser nombres de ramos activos de la Biblioteca.
 * Un productor existente también puede conservar valores que ya tenía, aunque
 * ya no existan como ramo actual.
 */
async function assertEspecialidadesPermitidas(
  especialidades: string[] | undefined,
  historicasRaw?: string | null,
): Promise<void> {
  if (especialidades === undefined || especialidades.length === 0) return;

  const requested = [
    ...new Set(especialidades.map((value) => value.trim()).filter(Boolean)),
  ];

  const ramosActivos = await prisma.ramo.findMany({
    where: {
      bibliotecaId: BIBLIOTECA_ID,
      activo: true,
    },
    select: { nombre: true },
  });

  const allowed = new Set(ramosActivos.map((ramo) => ramo.nombre.trim()));

  for (const historical of parseEspecialidadesJson(historicasRaw ?? null)) {
    allowed.add(historical);
  }

  if (requested.some((value) => !allowed.has(value))) {
    throw new AppError(422, 'Una o más especialidades no están disponibles');
  }
}

export const producersService = {
  /**
   * Listado administrativo de productores. Acotado a cuentas APROBADAS: las
   * solicitudes PENDIENTES/RECHAZADAS no son "productores" de la plataforma y se
   * gestionan en `listSolicitudes`. Así el alta por autorregistro no contamina la
   * gestión habitual de productores.
   */
  async list(query: ListProducersQuery): Promise<AdminProducerRow[]> {
    const where: Prisma.ProductorWhereInput = {
      usuario: {
        estadoRegistro: 'APROBADO',
        ...(query.activo === undefined ? {} : { activo: query.activo }),
      },
    };

    return prisma.productor.findMany({
      where,
      include: adminProducerInclude,
      orderBy: { id: 'desc' },
    });
  },

  /**
   * Listado de solicitudes de registro (autorregistro). Filtra por estado y permite
   * buscar por nombre, apellido, DNI, email o matrícula. Devuelve el DTO admin, que
   * incluye los datos personales/profesionales necesarios para revisar (DNI, email),
   * sin exponer el hash de contraseña.
   *
   * `consentedAt` sólo se completa en el autorregistro: exigirlo deja afuera a los
   * productores previos, que la migración marcó como APROBADO.
   */
  async listSolicitudes(query: {
    estado?: EstadoRegistro;
    search?: string;
  }): Promise<AdminProducerRow[]> {
    const usuarioWhere: Prisma.UsuarioWhereInput = {
      rol: 'PRODUCTOR',
      consentedAt: { not: null },
      ...(query.estado ? { estadoRegistro: query.estado } : {}),
    };

    const where: Prisma.ProductorWhereInput = { usuario: usuarioWhere };

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { nombre: { contains: search, mode: 'insensitive' } },
        { apellido: { contains: search, mode: 'insensitive' } },
        { dni: { contains: search } },
        { matricula: { contains: search, mode: 'insensitive' } },
        { usuario: { is: { usuario: { contains: search.toLowerCase() } } } },
      ];
    }

    return prisma.productor.findMany({
      where,
      include: adminProducerInclude,
      orderBy: { id: 'desc' },
    });
  },

  async getById(id: number): Promise<AdminProducerRow | null> {
    return prisma.productor.findUnique({
      where: { id },
      include: adminProducerInclude,
    });
  },

  /**
   * Autorregistro público (POST /auth/register). Crea `Usuario` (rol PRODUCTOR,
   * `activo:false`, `estadoRegistro:PENDIENTE`) + `Productor` transaccionalmente.
   * El rol, el estado y la habilitación los fija el servidor; nunca el cliente.
   * No inicia sesión ni emite tokens. Reutiliza la geocodificación de dirección y
   * la generación de slug del alta administrativa.
   *
   * Anti-enumeración: honeypot y colisión de unicidad (email/DNI/matrícula) se
   * descartan en silencio devolviendo `persisted:false` — el controlador responde
   * siempre la misma confirmación genérica.
   */
  async register(input: CreateRegistroInput): Promise<{ persisted: boolean }> {
    // Honeypot: campo señuelo oculto. Si llega con valor es automatización simple;
    // se acepta en silencio (misma respuesta) pero no se persiste. Se descarta antes
    // de geocodificar para no abusar del servicio externo con tráfico de bots.
    if (typeof input.website === 'string' && input.website.trim() !== '') {
      return { persisted: false };
    }

    const emailNorm = input.email.trim().toLowerCase();
    const matricula = input.matricula.trim();

    // Geocodifica la dirección (reutiliza el flujo del alta admin). `localidad`
    // se conserva como `ciudad`; las coordenadas salen de `direccion`. Un texto
    // no ubicable lanza 400 — es un error de datos legítimo, no enumeración.
    const location = await resolveFinalLocation({
      ciudad: input.localidad,
      direccion: input.direccion,
    });
    const direccion = location.direccion?.trim();
    if (!direccion || location.latitud === undefined || location.longitud === undefined) {
      throw new AppError(
        400,
        'No se pudo ubicar la dirección. Verificá el texto e intentá de nuevo.',
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const slugBase = slugifyBase(input.nombre.trim(), input.apellido.trim());
    const slug = await ensureUniqueSlug(slugBase);

    try {
      await prisma.$transaction(async (tx) => {
        const usuario = await tx.usuario.create({
          data: {
            usuario: emailNorm,
            passwordHash,
            rol: 'PRODUCTOR',
            activo: false,
            estadoRegistro: 'PENDIENTE',
            consentedAt: new Date(),
            privacyVersion: REGISTRO_PRIVACY_VERSION,
          },
        });

        await tx.productor.create({
          data: {
            usuarioId: usuario.id,
            slug,
            nombre: input.nombre.trim(),
            apellido: input.apellido.trim(),
            dni: input.dni,
            matricula,
            telefono: input.telefono.trim(),
            ciudad: location.ciudad || direccion,
            direccion,
            latitud: location.latitud,
            longitud: location.longitud,
            verificado: false,
          },
        });
      });
      return { persisted: true };
    } catch (err) {
      // Anti-enumeración: una colisión de unicidad (email/DNI/matrícula/slug) no se
      // revela. Se responde igual que un alta nueva y no se persiste un duplicado.
      // La integridad queda garantizada por las restricciones únicas de la BD.
      if (isPrismaUniqueViolation(err)) {
        return { persisted: false };
      }
      throw err;
    }
  },

  async update(id: number, input: UpdateAdminProducerInput): Promise<AdminProducerRow> {
    const current = await prisma.productor.findUnique({
      where: { id },
      include: { usuario: { select: { id: true, usuario: true } } },
    });
    if (!current) {
      throw new AppError(404, 'Productor no encontrado');
    }

    await assertEspecialidadesPermitidas(input.especialidades, current.especialidades);

    const dataProductor = buildProductorUpdateFromAdmin(input);

    if (
      input.direccion !== undefined ||
      input.ciudad !== undefined ||
      input.latitud !== undefined ||
      input.longitud !== undefined
    ) {
      const location = await resolveFinalLocation(input);
      if (location.ciudad !== undefined) dataProductor.ciudad = location.ciudad;
      if (location.direccion !== undefined) dataProductor.direccion = location.direccion;
      if (location.latitud !== undefined) dataProductor.latitud = location.latitud;
      if (location.longitud !== undefined) dataProductor.longitud = location.longitud;
    }

    const emailNorm = input.email !== undefined ? input.email.trim().toLowerCase() : undefined;

    try {
      const updated = await prisma.$transaction(async (tx) => {
        if (emailNorm !== undefined && emailNorm !== current.usuario.usuario) {
          const taken = await tx.usuario.findFirst({
            where: { usuario: emailNorm, id: { not: current.usuario.id } },
            select: { id: true },
          });
          if (taken) {
            throw new AppError(409, 'El email ya está registrado');
          }
          await tx.usuario.update({
            where: { id: current.usuario.id },
            data: { usuario: emailNorm },
          });
        }

        if (Object.keys(dataProductor).length > 0) {
          await tx.productor.update({
            where: { id },
            data: dataProductor,
          });
        }

        await syncRedesSociales(tx, id, input.redesSociales);

        return tx.productor.findUniqueOrThrow({
          where: { id },
          include: adminProducerInclude,
        });
      });
      return updated;
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (isPrismaUniqueViolation(err)) {
        throw new AppError(409, 'Conflicto de unicidad');
      }
      throw err;
    }
  },

  async setActivo(id: number, activo: boolean): Promise<AdminProducerRow> {
    const current = await prisma.productor.findUnique({
      where: { id },
      select: { usuarioId: true, usuario: { select: { estadoRegistro: true } } },
    });
    if (!current) {
      throw new AppError(404, 'Productor no encontrado');
    }

    // Activar una cuenta no puede usarse para saltear la aprobación: sólo una
    // solicitud APROBADA puede habilitarse. PENDIENTE/RECHAZADO se resuelven por
    // `approveSolicitud`/`rejectSolicitud`, nunca por el toggle de activo.
    if (activo && current.usuario.estadoRegistro !== 'APROBADO') {
      throw new AppError(
        409,
        'La cuenta no está aprobada. Resolvé la solicitud de registro antes de activarla.',
      );
    }

    await prisma.$transaction([
      prisma.usuario.update({
        where: { id: current.usuarioId },
        data: {
          activo,
          ...(activo ? {} : { tokenVersion: { increment: 1 } }),
        },
      }),
      ...(activo
        ? []
        : [
            prisma.sesionToken.deleteMany({
              where: { usuarioId: current.usuarioId },
            }),
          ]),
    ]);

    const row = await prisma.productor.findUnique({
      where: { id },
      include: adminProducerInclude,
    });
    if (!row) {
      throw new AppError(404, 'Productor no encontrado');
    }
    return row;
  },

  /** Restablecimiento admin: no requiere la contraseña actual del productor. */
  async resetPassword(productorId: number, input: { newPassword: string }): Promise<void> {
    const current = await prisma.productor.findUnique({
      where: { id: productorId },
      select: { usuarioId: true },
    });
    if (!current) {
      throw new AppError(404, 'Productor no encontrado');
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await prisma.$transaction([
      prisma.usuario.update({
        where: { id: current.usuarioId },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      }),
      prisma.sesionToken.deleteMany({ where: { usuarioId: current.usuarioId } }),
    ]);
  },

  /**
   * Aprueba una solicitud PENDIENTE: estado→APROBADO, habilita la cuenta
   * (`activo:true`) y registra la auditoría (admin + fecha). NO toca `verificado`
   * (el distintivo profesional es independiente). La transición es compare-and-swap
   * (`updateMany` con guard `estadoRegistro:'PENDIENTE'`): una solicitud ya resuelta
   * o una aprobación concurrente resulta en `count === 0` → 409, nunca doble alta.
   */
  async approveSolicitud(productorId: number, adminId: number): Promise<AdminProducerRow> {
    const prod = await prisma.productor.findUnique({
      where: { id: productorId },
      select: { usuarioId: true },
    });
    if (!prod) {
      throw new AppError(404, 'Solicitud no encontrada');
    }

    const result = await prisma.usuario.updateMany({
      where: { id: prod.usuarioId, estadoRegistro: 'PENDIENTE' },
      data: {
        estadoRegistro: 'APROBADO',
        activo: true,
        revisadoPorId: adminId,
        revisadoEn: new Date(),
        motivoRechazo: null,
      },
    });
    if (result.count !== 1) {
      throw new AppError(409, 'La solicitud ya fue resuelta');
    }

    const row = await prisma.productor.findUnique({
      where: { id: productorId },
      include: adminProducerInclude,
    });
    if (!row) {
      throw new AppError(404, 'Solicitud no encontrada');
    }
    return row;
  },

  /**
   * Rechaza una solicitud PENDIENTE: estado→RECHAZADO, deja la cuenta inhabilitada
   * (`activo:false`) y registra motivo + admin + fecha. Mismo compare-and-swap que
   * la aprobación para evitar doble resolución / carreras. El rechazo nunca se
   * revierte con una edición ordinaria.
   */
  async rejectSolicitud(
    productorId: number,
    adminId: number,
    motivo: string,
  ): Promise<AdminProducerRow> {
    const prod = await prisma.productor.findUnique({
      where: { id: productorId },
      select: { usuarioId: true },
    });
    if (!prod) {
      throw new AppError(404, 'Solicitud no encontrada');
    }

    const result = await prisma.usuario.updateMany({
      where: { id: prod.usuarioId, estadoRegistro: 'PENDIENTE' },
      data: {
        estadoRegistro: 'RECHAZADO',
        activo: false,
        motivoRechazo: motivo.trim(),
        revisadoPorId: adminId,
        revisadoEn: new Date(),
      },
    });
    if (result.count !== 1) {
      throw new AppError(409, 'La solicitud ya fue resuelta');
    }

    const row = await prisma.productor.findUnique({
      where: { id: productorId },
      include: adminProducerInclude,
    });
    if (!row) {
      throw new AppError(404, 'Solicitud no encontrada');
    }
    return row;
  },

  /**
   * Elimina definitivamente una solicitud RECHAZADA, liberando email/DNI/matrícula
   * para una nueva postulación legítima. Sólo opera sobre RECHAZADO: aprobadas y
   * pendientes no se borran por esta vía. El borrado del `Usuario` cascada al
   * `Productor`, `SesionToken`, etc. (onDelete: Cascade en el schema).
   */
  async deleteSolicitudRechazada(productorId: number): Promise<void> {
    const prod = await prisma.productor.findUnique({
      where: { id: productorId },
      select: { usuarioId: true, usuario: { select: { estadoRegistro: true } } },
    });
    if (!prod) {
      throw new AppError(404, 'Solicitud no encontrada');
    }
    if (prod.usuario.estadoRegistro !== 'RECHAZADO') {
      throw new AppError(409, 'Sólo se pueden eliminar solicitudes rechazadas');
    }

    await prisma.usuario.delete({ where: { id: prod.usuarioId } });
  },

  async getMe(usuarioId: number) {
    const row = await findProductorByUsuarioId(usuarioId);
    if (!row) {
      throw new AppError(404, 'Perfil de productor no encontrado');
    }
    return toProducerProfileDto(row);
  },

  async updateMe(usuarioId: number, input: UpdateMyProfileInput) {
    const current = await findProductorByUsuarioId(usuarioId);
    if (!current) {
      throw new AppError(404, 'Perfil de productor no encontrado');
    }

    await assertEspecialidadesPermitidas(input.especialidades, current.especialidades);

    const dataProductor = buildProductorUpdateFromMyProfile(input);

    if (
      input.direccion !== undefined ||
      input.ciudad !== undefined ||
      input.latitud !== undefined ||
      input.longitud !== undefined
    ) {
      const location = await resolveFinalLocation(input);
      if (location.ciudad !== undefined) dataProductor.ciudad = location.ciudad;
      if (location.direccion !== undefined) dataProductor.direccion = location.direccion;
      if (location.latitud !== undefined) dataProductor.latitud = location.latitud;
      if (location.longitud !== undefined) dataProductor.longitud = location.longitud;
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(dataProductor).length > 0) {
        await tx.productor.update({
          where: { id: current.id },
          data: dataProductor,
        });
      }

      await syncRedesSociales(tx, current.id, input.redesSociales);

      return tx.productor.findUniqueOrThrow({
        where: { id: current.id },
        include: productorProfileInclude,
      });
    });

    return toProducerProfileDto(updated);
  },

  async uploadCertificacionMe(
    usuarioId: number,
    file: Express.Multer.File,
    nombre?: string,
  ) {
    const current = await findProductorByUsuarioId(usuarioId);
    if (!current) {
      throw new AppError(404, 'Perfil de productor no encontrado');
    }
    return addCertificacion(current.id, file, nombre);
  },

  async deleteCertificacionMe(usuarioId: number, certId: number) {
    const current = await findProductorByUsuarioId(usuarioId);
    if (!current) {
      throw new AppError(404, 'Perfil de productor no encontrado');
    }
    await removeCertificacion(current.id, certId);
  },

  async uploadFotoMe(usuarioId: number, file: Express.Multer.File) {
    const current = await findProductorByUsuarioId(usuarioId);
    if (!current) {
      throw new AppError(404, 'Perfil de productor no encontrado');
    }
    await replaceFoto(current.id, current.foto, file);

    const updated = await findProductorByUsuarioId(usuarioId);
    if (!updated) {
      throw new AppError(404, 'Perfil de productor no encontrado');
    }
    return toProducerProfileDto(updated);
  },

  async uploadCertificacionAdmin(
    productorId: number,
    file: Express.Multer.File,
    nombre?: string,
  ) {
    const current = await prisma.productor.findUnique({
      where: { id: productorId },
      select: { id: true },
    });
    if (!current) {
      throw new AppError(404, 'Productor no encontrado');
    }
    return addCertificacion(productorId, file, nombre);
  },

  async deleteCertificacionAdmin(productorId: number, certId: number) {
    const current = await prisma.productor.findUnique({
      where: { id: productorId },
      select: { id: true },
    });
    if (!current) {
      throw new AppError(404, 'Productor no encontrado');
    }
    await removeCertificacion(productorId, certId);
  },

  async getBySlug(slug: string) {
    const row = await findProductorBySlugActive(slug);
    if (!row) {
      throw new AppError(404, 'Productor no encontrado');
    }
    return toPublicProducerProfileDto(row);
  },

  async listForMap(): Promise<MapProducerRow[]> {
    return prisma.productor.findMany({
      where: {
        // Público: sólo productores APROBADOS y activos (gate explícito).
        usuario: { activo: true, estadoRegistro: 'APROBADO' },
        latitud: {
          not: null,
          gte: LATITUDE_MIN,
          lte: LATITUDE_MAX,
        },
        longitud: {
          not: null,
          gte: LONGITUDE_MIN,
          lte: LONGITUDE_MAX,
        },
      },
      select: {
        slug: true,
        nombre: true,
        apellido: true,
        tituloProfesional: true,
        ciudad: true,
        direccion: true,
        latitud: true,
        longitud: true,
        foto: true,
        whatsapp: true,
        verificado: true,
        especialidades: true,
        redesSociales: {
          select: { plataforma: true, url: true, orden: true },
          orderBy: { orden: 'asc' },
        },
      },
      orderBy: { nombre: 'asc' },
    });
  },
};

export { toAdminProducerDto, toMapProducerDto, toProducerProfileDto, toPublicProducerProfileDto };
export type { AdminProducerRow, MapProducerRow };
