import { z } from 'zod';
import {
  LATITUDE_MAX,
  LATITUDE_MIN,
  LONGITUDE_MAX,
  LONGITUDE_MIN,
} from '../lib/coordinates.js';
import { passwordSchema } from '../lib/passwordPolicy.js';
import { especialidadesSchema, redesSocialesSchema } from './producerProfile.schema.js';

const LATITUDE_MESSAGE = 'La latitud debe estar entre -90 y 90';
const LONGITUDE_MESSAGE = 'La longitud debe estar entre -180 y 180';

function optionalCoordinatePreprocess(value: unknown) {
  if (value === null || value === '') return undefined;
  if (typeof value === 'string') return Number(value);
  return value;
}

const optionalTrimmedString = z.preprocess(
  (value) => (value === null ? undefined : value),
  z.string().trim().optional(),
);

const optionalUrlString = z.preprocess(
  (value) => (value === null ? undefined : value),
  z.string().trim().url().optional().or(z.literal('')),
);

const optionalLatitude = z.preprocess(
  optionalCoordinatePreprocess,
  z
    .number()
    .finite({ message: LATITUDE_MESSAGE })
    .min(LATITUDE_MIN, { message: LATITUDE_MESSAGE })
    .max(LATITUDE_MAX, { message: LATITUDE_MESSAGE })
    .optional(),
);

const optionalLongitude = z.preprocess(
  optionalCoordinatePreprocess,
  z
    .number()
    .finite({ message: LONGITUDE_MESSAGE })
    .min(LONGITUDE_MIN, { message: LONGITUDE_MESSAGE })
    .max(LONGITUDE_MAX, { message: LONGITUDE_MESSAGE })
    .optional(),
);

const optionalNonNegativeInteger = z.preprocess(
  (value) => {
    if (value === null || value === '') return undefined;
    if (typeof value === 'string') return Number(value);
    return value;
  },
  z.number().int().min(0).optional(),
);

const optionalStringArray = z.preprocess(
  (value) => (value === null ? undefined : value),
  z.array(z.string().trim().min(1)).optional(),
);

const optionalSpecialtyArray = z.preprocess(
  (value) => {
    if (value === null) return undefined;
    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === 'object' && item !== null && 'clave' in item)
    ) {
      return value.map((item) => (item as { clave: unknown }).clave);
    }
    return value;
  },
  especialidadesSchema.optional(),
);

const producerCoreFields = {
  nombre: z.string().trim().min(1, { message: 'Nombre requerido' }),
  apellido: z.string().trim().min(1, { message: 'Apellido requerido' }),
  email: z.string().trim().email({ message: 'Email invalido' }),
  telefono: optionalTrimmedString,
};

const producerExtendedFields = {
  bio: optionalTrimmedString,
  ciudad: optionalTrimmedString,
  direccion: optionalTrimmedString,
  whatsapp: optionalTrimmedString,
  foto: optionalUrlString,
  idiomas: optionalStringArray,
  latitud: optionalLatitude,
  longitud: optionalLongitude,
  especialidades: optionalSpecialtyArray,
  redesSociales: z.preprocess((value) => (value === null ? undefined : value), redesSocialesSchema),
  matricula: optionalTrimmedString.or(z.literal('')),
  verificado: z.boolean().optional(),
  anosExperiencia: optionalNonNegativeInteger,
  clientesActivos: optionalNonNegativeInteger,
  tituloProfesional: optionalTrimmedString,
};

const producerPatchFields = z
  .object({
    ...producerCoreFields,
    ...producerExtendedFields,
  })
  .strict()
  .partial();

/** Actualizacion parcial: al menos un campo debe enviarse. */
export const updateProducerSchema = producerPatchFields.refine(
  (fields) => Object.values(fields).some((v) => v !== undefined),
  { message: 'Se requiere al menos un campo para actualizar' },
);

/** Cambio explicito de cuenta activa/inactiva (Usuario.activo). */
export const updateProducerStatusSchema = z.object({
  activo: z.boolean(),
});

/** Restablecimiento admin: no pide la contraseña actual (MAPS-016). */
export const resetProducerPasswordSchema = z
  .object({
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1),
  })
  .strict()
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'La confirmación no coincide',
    path: ['confirmPassword'],
  });

/** `id` numerico en path (Express entrega string; coerce a entero). */
export const producerIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

/** Query del listado de solicitudes de registro: filtro por estado + búsqueda. */
export const listSolicitudesQuerySchema = z
  .object({
    estado: z.preprocess(
      (val) => {
        const s = Array.isArray(val) ? val[0] : val;
        if (typeof s !== 'string' || s.trim() === '') return undefined;
        return s.trim().toUpperCase();
      },
      z.enum(['PENDIENTE', 'APROBADO', 'RECHAZADO']).optional(),
    ),
    search: z.preprocess(
      (val) => {
        const s = Array.isArray(val) ? val[0] : val;
        if (typeof s !== 'string') return undefined;
        const t = s.trim();
        return t === '' ? undefined : t.slice(0, 120);
      },
      z.string().optional(),
    ),
  })
  .strict();

/** Rechazo de una solicitud: motivo obligatorio (auditoría). No se expone públicamente. */
export const rejectSolicitudSchema = z
  .object({
    motivo: z
      .string()
      .trim()
      .min(3, { message: 'Indicá un motivo de rechazo (mínimo 3 caracteres)' })
      .max(500, { message: 'Máximo 500 caracteres' }),
  })
  .strict();

/** Query opcional para listar productores por cuenta activa/inactiva. */
export const listProducersQuerySchema = z
  .object({
    activo: z.preprocess(
      (val) => {
        const s = Array.isArray(val) ? val[0] : val;
        if (typeof s !== 'string') return undefined;
        const t = s.trim();
        if (t === '') return undefined;
        return t;
      },
      z.enum(['true', 'false']).optional(),
    ),
  })
  .transform((q): { activo?: boolean } => {
    if (q.activo === undefined) return {};
    return { activo: q.activo === 'true' };
  });
