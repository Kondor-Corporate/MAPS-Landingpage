# Changelog

Todos los cambios relevantes del proyecto MAPS Asesores se resumen en este archivo.

Este changelog es release-oriented: lista cambios importantes para producto, arquitectura, infraestructura o experiencia de desarrollo. No reemplaza a los TDDs ni a los work-logs, que conservan el detalle tecnico de cada feature.

Formato basado en [Keep a Changelog](https://keepachangelog.com/) y versionado semantico cuando el proyecto defina versiones formales.

---

## [Sin publicar]

Entregas posteriores a la etapa documentada antigua (docs vivos + Docker + auth base). No reconstruye cada commit.

### Added

- Autorregistro y aprobación de productores (rama `feat/producer-self-registration`, diciembre 2026): reemplaza el alta manual (el admin fijaba la contraseña) por un autorregistro público `POST /api/v1/auth/register` (crea `Usuario` PRODUCTOR `estadoRegistro=PENDIENTE`, `activo=false`, + `Productor` en una transacción; no inicia sesión) y una gestión admin de solicitudes: `GET /producers/solicitudes?estado&search`, `POST /:id/aprobar`, `POST /:id/rechazar` (motivo obligatorio), `DELETE /:id/solicitud` (sólo RECHAZADA; libera email/DNI/matrícula para re-registro). Aprobar/rechazar es compare-and-swap sobre `PENDIENTE` (una solicitud no se resuelve dos veces → 409). Tres conceptos independientes: `Usuario.estadoRegistro` (PENDIENTE/APROBADO/RECHAZADO), `Usuario.activo` (habilitación operativa) y `Productor.verificado` (distintivo profesional; aprobar no lo setea). Frontend: página pública `/registro` (guest-only), panel admin "Solicitudes de registro" (`/admin/solicitudes`: dashboard por estado, detalle, aprobar/rechazar/eliminar) y badge de pendientes en el sidebar con contador sincronizado al instante tras cada acción vía store compartido (`solicitudesPendingStore`). Documentado en `docs/modules/autorregistro-productores.md`.
- Cierre de R6 (release operations), solo en el repositorio y sin ejecutar contra GCP: endurecimiento de `release-promote.yml` (inputs por entorno validados, permisos por job, Terraform fijado, backend explícito, verificación de la corrida de verify), validación del plan contra las imágenes aprobadas, verificación posterior por modo de plan, rollback al baseline R5 registrable, política de retención de Artifact Registry en simulación (R6-D) con informe de protección, y procedimiento acotado para llevar la automatización a `main`. Tras la revisión independiente: verify, plan y apply quedan ligados al mismo commit de `main` (`automation_sha`), el apply verifica el punto de partida contra el registro de despliegues y Cloud Run antes de cambiar nada, el informe de retención separa simulación de protecciones obligatorias, y las instrucciones del operador distinguen PowerShell de Bash. Ver `docs/R6_RELEASE_OPERATIONS_PLAN.md`; R6-C y R6-D no están operativos hasta ensayarlos en GCP.
- Noticias fullstack reales (`/api/v1/news`): CRUD admin, listados público/intranet, visibilidad y publicación. Los mocks dejaron de alimentar el flujo principal.
- Galería y portada de noticias por upload de archivo (storage adapter; no URL pegada en el body).
- Geolocalización de productores (Nominatim) y mapa público con coordenadas persistidas.
- Alta de productores con contraseña inicial individual definida por el administrador (`POST /api/v1/producers`), en reemplazo de la contraseña global compartida.
- Cambio de contraseña self-service canónico para cualquier `Usuario` autenticado (`PATCH /api/v1/auth/me/password`): PRODUCTOR, ADMIN y SUPERADMIN. Requiere contraseña actual, política existente y nueva distinta de la actual (D1A).
- Alias temporal `PATCH /api/v1/producers/me/password` conservado solo para `PRODUCTOR`, apuntando a la misma lógica y al mismo rate limiter de Auth.
- Restablecimiento de contraseña por administrador (`PATCH /api/v1/producers/:id/password`), sin requerir la contraseña anterior, exclusivo para roles admin.
- Columna "Usuario" (email de acceso) en la tabla de productores del dashboard admin, con accion "Restablecer contraseña" en el menu de la fila.
- Boton "Cambiar contraseña" en el header del perfil privado del productor, que abre el cambio de contraseña como modal (antes requeria scrollear a una seccion fija).
- Subida de foto de perfil propia haciendo click en el avatar (`POST /api/v1/producers/me/foto`, JPG/PNG/WEBP hasta 5MB), reutilizando el storage adapter (local, GCS o S3).
- Validacion de contraseña en tiempo real (mientras se escribe) y boton de mostrar/ocultar en los tres formularios de contraseña (alta admin, reset admin, cambio self-service).
- Tests de integracion backend para alta con password individual, alias self-service de productor, reset admin y subida de foto de perfil (`backend/tests/producers.integration.test.ts`, `backend/tests/producersProfile.integration.test.ts`).
- Tests de integracion del cambio self-service canónico en Auth para PRODUCTOR, ADMIN y SUPERADMIN (`backend/tests/auth.integration.test.ts`).
- Gestión de cuentas `ADMIN` por `SUPERADMIN` (D1B, 2026-09-02): API `/api/v1/admins` (listado, alta, edición de usuario, activar/desactivar, reset de password), pantalla `/admin/admins` (card “Cuenta principal”, filtros client-side, tabla/cards, toasts) y tests de integración (`backend/tests/admins.integration.test.ts`).
- Logout robusto de producto (D2A, rama `fix/d2-auth-session-hardening`): `POST /api/v1/auth/logout` sin `authenticate`, revocacion por refresh (cookie prioritaria), idempotente, validacion criptografica previa a BD, tests ampliados en `backend/tests/auth.integration.test.ts`; interceptor Axios excluye `/auth/logout` del retry automatico.
- Validacion de contenido real en uploads (D3A, rama `fix/d3a-file-content-validation`): detector interno por firmas binarias en certificaciones, foto de perfil y portada/galeria de noticias; tests unitarios e integracion ampliados (`detectAllowedUploadType`, `uploadContentValidation`, `producersProfile`, `news-imagenes`).
- Dockerizacion fullstack de desarrollo con servicios `frontend`, `backend` y `db`.
- Documentacion viva del modulo Auth/Routing en `docs/modules/auth.md`.
- Indice general de documentacion en `docs/README.md`.
- Guia de contribucion en `docs/CONTRIBUTING.md`.
- Template de Pull Request en `.github/pull_request_template.md`.
- Arquitectura viva en `docs/ARCHITECTURE.md`.
- Estrategia de testing en `docs/TESTING.md`.
- Guia de migraciones y seed en `docs/MIGRATIONS.md`.
- Snapshot actualizado del repositorio en `docs/inventario-proyecto.md`.
- Documentacion viva de modulos en `docs/modules/`: productores, biblioteca, web publica, noticias y administradores.
- Preparación y puesta en marcha de staging en GCP (Cloud Run, Cloud SQL, GCS, jobs migrate/bootstrap). Contrato: `docs/GCP_STAGING_RUNBOOK.md`.

### Changed

- Migración aditiva `20261222194501_add_estado_registro_productor` (enum `EstadoRegistro`; `Usuario.estado_registro NOT NULL DEFAULT 'APROBADO'` + `motivo_rechazo`, `revisado_por_id` FK self `ON DELETE SET NULL`, `revisado_en`, `consented_at`, `privacy_version` nullable; índice `Usuario(rol, estado_registro)`). No destructiva y compatible hacia atrás: el `DEFAULT 'APROBADO'` deja a todos los productores existentes con acceso en un solo paso sin backfill manual ni downtime; el seed marca admin/superadmin/user como APROBADO. Orden de despliegue seguro: migración → backend → frontend.
- CTA público "Postularse" reemplazado por "Registrate" (HeroSection y login dirigen a `/registro`). La visibilidad pública (mapa y perfil por slug) y el acceso a la intranet exigen `estadoRegistro=APROBADO` explícito; login y refresh devuelven 403 para cuentas PENDIENTE/RECHAZADO/desactivadas sólo tras validar la contraseña.
- Optimización de costos de infraestructura (R7, rama `infra/cost-optimization`, noviembre 2026): Cloud SQL baja de `db-custom-1-3840` a `db-f1-micro` (variable `database_tier`, cambio in-place, sin tocar datos, backups ni PITR) y el backend de Cloud Run baja de 1 GiB a 512 MiB de memoria (variable `backend_memory`), tras 14 días de métricas reales que muestran uso muy por debajo de ambos techos. CPU, memoria, concurrencia y máximo de instancias de ambos servicios de Cloud Run quedan parametrizados en el root para escalar sin editar `runtime-services`. No se tocó el balanceador, Cloudflare, DNS, Secret Manager, VPC ni la arquitectura de autenticación. Ver `docs/GCP_PRODUCTION_RUNBOOK.md#r7--optimización-de-costos-de-infraestructura-noviembre-2026`.
- Web pública: copy y flujo de conversión, footer/SEO básico de landing, sección institucional "Nuestro equipo" con datos estáticos (`OurTeamSection`; no es la red de asesores del mapa).
- Estabilización QA posterior a noticias/mapa/credenciales: cookies/host canónico local, biblioteca demo y pulido de intranet/admin.
- El cambio de contraseña propia deja de ser un flujo del dominio Productor: vive en Auth (service, schema, limiter y formulario compartido). Productor, Admin y Superadmin usan el mismo formulario; tras el éxito se limpia el auth store y se vuelve a login, sin `POST /auth/logout` (D1A).
- `POST /api/v1/auth/logout` deja de exigir access token ni middleware `authenticate`: la sesion se identifica solo por refresh (cookie `maps_refresh` con prioridad; body solo si `allowRefreshBody`). Logout idempotente con limpieza de cookie; revocacion server-side via SHA-256 + `SesionToken.deleteMany({ tokenHash })` tras `jwt.verify(..., { ignoreExpiration: true })` y `typ === 'refresh'` (D2A).
- Tabla de productores del dashboard admin: la columna "DNI" fue reemplazada por "Usuario" (email de acceso); el buscador admin ya no filtra por DNI.
- Integridad de coordenadas de productores (D3B, rama `fix/d3b-coordinate-bounds`): inputs admin/perfil y geocoding validan finitud y bounds globales; cache positivo se revalida; DTOs neutralizan legacy invalido y `/producers/map` lo excluye. Sin migracion DB ni cambios frontend.
- Consistencia Storage ↔ DB (D3C, rama `fix/d3c-storage-db-consistency`): PostgreSQL pasa a ser la fuente de verdad operativa para certificaciones, foto y assets de noticias; CREATE/REPLACE compensan uploads nuevos ante fallo DB, DELETE realiza DB-first y cleanup posterior best-effort observable; Local/S3 solo eliminan URLs managed reconocidas. Sin migraciones, cambios frontend ni cambios de contrato HTTP.
- `DEFAULT_PRODUCER_PASSWORD` pasa a ser opcional y queda acotada a `prisma/seed.ts`; ya no participa del alta real de productores.
- "Editar perfil" (intranet) ya no tiene un campo de texto "URL foto"; la foto se gestiona exclusivamente subiendo una imagen desde el avatar.
- Convenciones documentales actualizadas con fuentes de verdad y relacion entre README, modulos, TDDs y work-logs.
- README raiz actualizado como onboarding actual del proyecto.
- Work-log MAPS-011 de Biblioteca Digital aclarado como historico y supersedido por MAPS-012 para API/persistencia.

### Fixed

- Import de errores JWT desde `jsonwebtoken` compatible con runtime ESM/CommonJS.
- Imagen Docker del backend ajustada a Debian slim para compatibilidad Prisma/OpenSSL.

### Removed

- Alta manual de productores `POST /api/v1/producers` (controller/service/`createProducerSchema`) y alta pública de postulaciones `POST /api/v1/postulaciones` (service/schema/`postulacionLimiter`/`postulacionPrivacy`). Se conservan la tabla `Postulacion`, sus datos históricos y la gestión administrativa de lectura/borrado (`GET`/`DELETE /postulaciones` + UI admin). Frontend: eliminados `PostulacionModal` público y su servicio/tipo/test, el cliente `createProducer`/`CreateProducerPayload` y el botón "Nuevo productor" del toolbar; `ProducerFormModal` queda sólo-edición.
- Formulario `frontend/src/modules/intranet/components/ChangePasswordForm.tsx`; el cambio self-service usa `frontend/src/modules/auth/components/ChangePasswordForm.tsx` (D1A).

### Security

- Autorregistro endurecido sin CAPTCHA, reutilizando las defensas del flujo de postulaciones: rate limiting Redis por IP + email normalizado (fail-open, headers `RateLimit-*` ocultos), honeypot `website` con descarte silencioso, y validación Zod `.strict()` anti mass-assignment (el servidor fija `rol/activo/verificado/estadoRegistro/...`). Anti-enumeración: una colisión de email/DNI/matrícula responde igual que un alta nueva (sin revelar), con la integridad garantizada por las `@unique` de la BD (sin TOCTOU). Login reordenado: `bcrypt.compare` siempre (hash señuelo si el usuario no existe) para no filtrar existencia por timing, y el estado de la cuenta sólo se informa tras credenciales válidas. El alta corre en transacción (sin `Usuario`/`Productor` huérfanos) y el perfil público nunca expone DNI, email, id ni motivo de rechazo.
- Se elimina el uso de una contraseña global compartida entre productores (`DEFAULT_PRODUCER_PASSWORD`) para el alta real; cada productor recibe una contraseña individual definida por el admin.
- Cambio self-service (`PATCH /auth/me/password`) y restablecimiento admin revocan las sesiones activas (`SesionToken`) del usuario afectado e incrementan `tokenVersion`, invalidando refresh y access tokens emitidos con la contraseña anterior. El controller limpia la cookie `maps_refresh` solo tras un cambio exitoso.
- Reset y cambio real de `usuario` de un `ADMIN`, y su desactivación (D1B), revocan las sesiones de **esa** cuenta (`tokenVersion++` + `SesionToken`); no limpian la cookie del SUPERADMIN caller. Reactivar y no-ops de mismo usuario/estado no revocan.
- Rate limiter de cambio de contraseña claveado por `req.user.sub` (no por IP); canónico y alias comparten la misma instancia/cupo.
- Logout de producto (`POST /auth/logout`, D2A) revoca la sesion refresh actual (hash en `SesionToken`) sin incrementar `tokenVersion` ni cerrar otras sesiones del mismo usuario. Tokens arbitrarios no provocan consultas BD. Si falla la revocacion en BD, el endpoint responde `500` pero limpia la cookie local. **Limitacion:** el access token ya emitido sigue valido hasta su expiracion natural (`JWT_EXPIRES_IN`, ~15 min habitual). Refresh rotation / reuse detection queda como deuda D2C (diferida).
- Uploads de certificaciones, fotos de perfil y portada/galeria de noticias validan el tipo aparente por firmas binarias antes de escribir en storage (D3A). El MIME detectado reemplaza a `file.mimetype` como metadata canonica hacia storage y columnas `mimeType` donde existen. Sin cambio de formatos permitidos, RBAC, visibilidad publica de certificaciones ni contratos HTTP publicos. Firma valida no equivale a archivo completo seguro (sin antivirus ni parsing profundo).
- Ningun endpoint de `/api/v1/producers` expone `passwordHash` en sus respuestas.

---

<!--
Guia de uso:

Cada PR que introduzca cambios relevantes debe agregar una entrada en [Sin publicar].

Categorias:

- Added: funcionalidades, documentos o capacidades nuevas.
- Changed: cambios sobre comportamiento existente, arquitectura o flujo de trabajo.
- Fixed: correcciones de bugs.
- Removed: funcionalidades, archivos o dependencias eliminadas.
- Security: cambios relacionados con seguridad.

Formato recomendado:

- Descripcion breve del cambio (#PR o MAPS-XXX).

Cuando se cierre una version o entrega, mover [Sin publicar] a una version fechada:

## [0.1.0] - YYYY-MM-DD
-->
