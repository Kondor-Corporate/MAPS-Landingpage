# Autorregistro y aprobación de productores

Reemplaza el alta manual de productores (el admin fijaba la contraseña) por un
**autorregistro público** + **aprobación/rechazo** administrativo. Hasta ser
aprobado, el productor no puede iniciar sesión ni aparecer públicamente.

## Ciclo de vida

```
Productor  ──POST /auth/register──▶  Usuario(PRODUCTOR, activo=false,
                                             estadoRegistro=PENDIENTE) + Productor
Admin      ──POST /producers/:id/aprobar──▶  estadoRegistro=APROBADO, activo=true
           ──POST /producers/:id/rechazar──▶  estadoRegistro=RECHAZADO, motivo
           ──DELETE /producers/:id/solicitud─▶ (sólo RECHAZADO) libera identidad
```

### Tres conceptos independientes (no colapsar en un booleano)
- **`Usuario.estadoRegistro`** (`PENDIENTE|APROBADO|RECHAZADO`): si el alta fue revisada y aprobada.
- **`Usuario.activo`**: habilitación operativa de una cuenta ya aprobada.
- **`Productor.verificado`**: distintivo profesional existente. La aprobación **no** lo setea.

Reglas (centralizadas en `producers.service` y `auth.service`):
- PENDIENTE / RECHAZADO / (APROBADO + inactivo) → no pueden iniciar sesión.
- Sólo APROBADO + activo accede a la intranet y aparece en mapa/perfil público.
- Activar una cuenta (`PATCH /:id/activo`) sobre no-APROBADO → 409 (no saltea la aprobación).
- Aprobar/rechazar es compare-and-swap sobre `estadoRegistro=PENDIENTE` → una solicitud no se resuelve dos veces.

## Endpoints

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Público (rate-limited + honeypot) | Crea solicitud PENDIENTE. No inicia sesión. |
| GET | `/api/v1/producers/solicitudes?estado&search` | ADMIN/SUPERADMIN | Lista solicitudes por estado + búsqueda. Sólo cuentas creadas por autorregistro (`consentedAt` no nulo). |
| POST | `/api/v1/producers/:id/aprobar` | ADMIN/SUPERADMIN | Aprueba y habilita. |
| POST | `/api/v1/producers/:id/rechazar` | ADMIN/SUPERADMIN | Rechaza (motivo obligatorio). |
| DELETE | `/api/v1/producers/:id/solicitud` | ADMIN/SUPERADMIN | Elimina una solicitud RECHAZADA (libera email/DNI/matrícula). |

**Eliminados:** `POST /api/v1/producers` (alta manual) y `POST /api/v1/postulaciones`
(alta pública de postulaciones). Se conservan la tabla `Postulacion`, sus datos y la
gestión administrativa (`GET`/`DELETE /postulaciones`), visible en el panel como
"Postulaciones anteriores" (`/admin/postulaciones`).

## Base de datos

Migración `20261222194501_add_estado_registro_productor` (aditiva, no destructiva):
- `enum EstadoRegistro { PENDIENTE, APROBADO, RECHAZADO }`.
- `Usuario.estado_registro EstadoRegistro NOT NULL DEFAULT 'APROBADO'` → **backfill: todas las filas existentes quedan APROBADO** (los productores actuales conservan acceso; no se inventan revisores ni fechas).
- `Usuario.{motivo_rechazo, revisado_por_id (FK self, ON DELETE SET NULL), revisado_en, consented_at, privacy_version}` (nullable).
- Índice `Usuario(rol, estado_registro)` para el listado de solicitudes.
- La unicidad de email (`Usuario.usuario`), DNI y matrícula ya existía a nivel de BD (`@unique`) y es la barrera de integridad del registro.

## Orden de despliegue (seguro)

1. **Migración**: `prisma migrate deploy` (aplica la migración aditiva; el `DEFAULT 'APROBADO'` cubre las filas existentes en un solo paso, sin downtime).
2. **Backend**: desplegar la nueva versión (ya emite 403 por estado, gatea visibilidad por APROBADO y expone los endpoints de solicitudes).
3. **Frontend**: desplegar (página `/registro`, panel de solicitudes, CTA actualizado).

El orden migración → backend → frontend evita que el frontend nuevo llame endpoints
aún inexistentes. La migración es compatible hacia atrás (el backend anterior ignora
las columnas nuevas), por lo que un despliegue escalonado no rompe.

**No ejecutar** `prisma migrate reset` ni migraciones contra producción desde local; no
modificar migraciones ya aplicadas; no borrar datos de producción.

## Seguridad

- Rate limiting Redis (IP + email normalizado) con fail-open; headers `RateLimit-*` ocultos.
- Honeypot `website`; descarte silencioso (misma respuesta) — anti-bot sin CAPTCHA.
- Zod estricto (`.strict()`) → anti mass-assignment: `rol/activo/verificado/estadoRegistro/...` los fija el servidor.
- Anti-enumeración: colisión de email/DNI/matrícula responde igual que un alta nueva (sin revelar), integridad garantizada por las `@unique` de la BD (sin TOCTOU). La confirmación indica, en todos los casos, contactar al equipo si ya existía una cuenta o solicitud.
- La política que se acepta en `/registro` se lee en `/privacidad`. Si cambia de forma sustancial, incrementar `REGISTRO_PRIVACY_VERSION`.
- Login: `bcrypt.compare` **siempre** (hash señuelo si el usuario no existe) → sin fuga por timing; el estado de la cuenta sólo se informa tras credenciales válidas.
- Transacción en el alta → sin Usuario/Productor huérfanos.
- Perfil público nunca expone DNI, email, id ni motivo de rechazo.

## Notificaciones / verificación de email (mejora futura)

El proyecto no dispone de infraestructura de correo (el soporte es por WhatsApp). El
flujo funciona de extremo a extremo sin email. Como mejora futura, si se incorpora un
proveedor de correo autorizado, podrían notificarse: registro recibido, aprobado,
rechazado; y verificarse el correo antes/durante la aprobación. **No** está simulado.

## Verificación manual

1. `/registro` → completar y enviar → mensaje de recepción, **sin** iniciar sesión.
2. Login con esas credenciales → 403 "pendiente de aprobación".
3. Admin → "Solicitudes de registro" (badge con contador) → Pendientes → Aprobar.
4. Login del productor → OK; aparece en el mapa y en su perfil público por slug.
5. Repetir con Rechazar (motivo) → login 403; el productor no es visible; eliminar la
   solicitud rechazada permite volver a registrarse con la misma identidad.
