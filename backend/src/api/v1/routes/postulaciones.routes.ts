import { Router } from 'express';
import { Rol } from '@prisma/client';
import { postulacionesController } from '../../../controllers/postulaciones.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize } from '../../../middlewares/authorize.js';
import { validate } from '../../../middlewares/validate.js';
import { postulacionIdParamSchema } from '../../../validations/postulacion.schema.js';

export const postulacionesRouter = Router();

const adminOnly = [authenticate, authorize(Rol.ADMIN, Rol.SUPERADMIN)] as const;
const superadminOnly = [authenticate, authorize(Rol.SUPERADMIN)] as const;

// El alta pública de postulaciones fue reemplazada por el autorregistro de
// productores (POST /auth/register). Se conservan los datos históricos y la
// gestión administrativa (listado + baja).

// Consulta administrativa (lectura restringida).
postulacionesRouter.get('/', ...adminOnly, postulacionesController.list);

// Eliminación física. La autorización no depende de que el frontend oculte la acción.
postulacionesRouter.delete(
  '/:id',
  ...superadminOnly,
  validate({ params: postulacionIdParamSchema }),
  postulacionesController.remove,
);
