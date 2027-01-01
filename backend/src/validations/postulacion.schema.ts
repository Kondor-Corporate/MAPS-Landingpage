import { z } from 'zod';

/** `id` numérico positivo en `DELETE /postulaciones/:id`. Local a este recurso. */
export const postulacionIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});
