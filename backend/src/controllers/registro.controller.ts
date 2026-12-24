import type { RequestHandler } from 'express';
import { producersService } from '../services/producers.service.js';
import type { CreateRegistroInput } from '../validations/registro.schema.js';

const REGISTRO_RECEIVED_MESSAGE =
  'Tu solicitud de registro fue recibida. Nuestro equipo revisará tus datos antes de habilitar tu acceso a la plataforma.';

export const registroController = {
  /**
   * POST /auth/register (público): crea una solicitud de registro de productor en
   * estado PENDIENTE. No inicia sesión ni devuelve tokens. La respuesta es siempre
   * la misma confirmación genérica (incluso ante honeypot o colisión de unicidad)
   * para no revelar detección anti-bot ni la existencia de una identidad previa
   * (anti-enumeración).
   */
  register: (async (req, res, next) => {
    try {
      const body = req.body as CreateRegistroInput;
      await producersService.register(body);
      res.status(201).json({
        data: null,
        message: REGISTRO_RECEIVED_MESSAGE,
        error: null,
      });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,
};
