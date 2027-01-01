import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { createRateLimitStore, rateLimitJsonHandler } from './rateLimitStore.js';

const RETRY_MESSAGE = 'Demasiados intentos de registro. Intentá nuevamente en unos minutos.';
const WINDOW_MS = 15 * 60 * 1000;

function registroIpMax(): number {
  if (process.env.NODE_ENV === 'test') return 10_000;
  if (process.env.NODE_ENV === 'development') return 100;
  return 10;
}

function registroIdentityMax(): number {
  if (process.env.NODE_ENV === 'test') return 10_000;
  if (process.env.NODE_ENV === 'development') return 100;
  return 5;
}

/** Email normalizado (trim + minúsculas) para unificar variantes triviales de la misma identidad. */
function normalizedEmail(req: Request): string {
  const body = req.body as { email?: unknown } | undefined;
  return typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
}

/**
 * Límite por IP del autorregistro público (anti-spam / abuso del geocoder).
 * Usa el store Redis compartido (distribuido entre instancias de Cloud Run) con
 * degradación fail-open. No expone encabezados `RateLimit-*` (ver `rateLimitJsonHandler`).
 */
export const registroIpLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: registroIpMax,
  standardHeaders: false,
  legacyHeaders: false,
  store: createRateLimitStore('rl:registro:ip:'),
  handler: rateLimitJsonHandler(RETRY_MESSAGE),
});

/**
 * Límite por **identidad (email) + origen (IP)**. Acota reintentos sobre un mismo
 * email sin permitir que un atacante bloquee globalmente a un tercero (la clave
 * incluye la IP, igual que el limitador de login). Distribuido vía Redis.
 */
export const registroIdentityLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: registroIdentityMax,
  standardHeaders: false,
  legacyHeaders: false,
  store: createRateLimitStore('rl:registro:acct:'),
  keyGenerator: (req: Request) => `${ipKeyGenerator(req.ip ?? '')}|${normalizedEmail(req)}`,
  handler: rateLimitJsonHandler(RETRY_MESSAGE),
});
