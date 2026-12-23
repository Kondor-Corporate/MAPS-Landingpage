import { z } from 'zod';
import { passwordSchema } from '../lib/passwordPolicy.js';

/**
 * Autorregistro público de un productor (POST /auth/register).
 *
 * DTO propio del registro — deliberadamente NO reutiliza el DTO administrativo
 * de alta. El cuerpo es público, por lo que esta validación es la única barrera
 * de integridad previa a la persistencia. `.strict()` rechaza cualquier atributo
 * extra (anti mass-assignment): el usuario no puede enviar `rol`, `activo`,
 * `verificado`, `estadoRegistro`, `revisadoPorId`, `creadoPorId`, `tokenVersion`,
 * etc.; esos los controla exclusivamente el servidor.
 */
export const createRegistroSchema = z
  .object({
    nombre: z
      .string()
      .trim()
      .min(1, { message: 'Ingresá tu nombre' })
      .max(80, { message: 'Máximo 80 caracteres' }),
    apellido: z
      .string()
      .trim()
      .min(1, { message: 'Ingresá tu apellido' })
      .max(80, { message: 'Máximo 80 caracteres' }),
    // DNI normalizado a dígitos (se quitan puntos/espacios) — mismo criterio que Postulacion.
    dni: z.preprocess(
      (value) => (typeof value === 'string' ? value.replace(/[.\s]/g, '') : value),
      z.string().regex(/^\d{7,9}$/, { message: 'DNI inválido (7 a 9 dígitos)' }),
    ),
    // Email normalizado a minúsculas: unifica variantes y coincide con `Usuario.usuario`.
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email({ message: 'Email inválido' })
      .max(180, { message: 'Máximo 180 caracteres' }),
    telefono: z
      .string()
      .trim()
      .min(6, { message: 'Ingresá un teléfono válido' })
      .max(30, { message: 'Máximo 30 caracteres' })
      .regex(/^[\d\s()+-]+$/, { message: 'Teléfono inválido' }),
    localidad: z
      .string()
      .trim()
      .min(2, { message: 'Ingresá tu localidad' })
      .max(120, { message: 'Máximo 120 caracteres' }),
    // La dirección se geocodifica en el servidor; mínimo 5 caracteres (igual que el alta admin).
    direccion: z
      .string()
      .trim()
      .min(5, { message: 'Ingresá tu dirección (mínimo 5 caracteres)' })
      .max(180, { message: 'Máximo 180 caracteres' }),
    matricula: z
      .string()
      .trim()
      .min(1, { message: 'Ingresá tu número de matrícula' })
      .max(40, { message: 'Máximo 40 caracteres' }),
    password: passwordSchema,
    confirmPassword: z.string().min(1, { message: 'Confirmá tu contraseña' }),
    /**
     * Consentimiento explícito de la política de privacidad. Sólo el literal
     * `true` es válido: `false`, ausente, `null`, `"true"` o `1` se rechazan.
     * El servidor registra el timestamp y la versión; el cliente no los envía.
     */
    consentimiento: z.literal(true, {
      errorMap: () => ({
        message: 'Debés aceptar la política de privacidad para registrarte.',
      }),
    }),
    /**
     * Honeypot anti-bot: campo señuelo oculto y fuera del tab-order. Los usuarios
     * legítimos lo envían vacío; si llega con valor es automatización. Se acepta en
     * el schema (no se devuelve 422) para no revelar la detección: el descarte
     * ocurre en silencio en el servicio.
     */
    website: z.string().max(200).optional(),
  })
  .strict()
  .refine((d) => d.password === d.confirmPassword, {
    message: 'La confirmación no coincide',
    path: ['confirmPassword'],
  });

export type CreateRegistroInput = z.infer<typeof createRegistroSchema>;
