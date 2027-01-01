import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';

vi.mock('../src/lib/geocode.js', () => ({
  geocodeAddress: vi.fn(async () => ({ latitud: -34.9214, longitud: -57.9545 })),
}));

const REGISTER = '/api/v1/auth/register';
const LOGIN = '/api/v1/auth/login';
const PRODUCERS = '/api/v1/producers';

const EMAIL_PREFIX = 'reg-admin-test-';
const MAT_MARKER = 'REGADMIN-';

let seq = 0;
function uniq() {
  seq += 1;
  return `${Date.now().toString().slice(-6)}${seq}`;
}

type RegPayload = ReturnType<typeof validPayload>;
function validPayload(overrides: Record<string, unknown> = {}) {
  const id = uniq();
  return {
    nombre: 'Ped',
    apellido: 'Registro',
    dni: `8${id.padStart(8, '0').slice(-8)}`.slice(0, 8),
    email: `${EMAIL_PREFIX}${id}@example.test`,
    telefono: '+54 11 5555-5555',
    localidad: 'La Plata',
    direccion: 'Calle 7 esq. 50, La Plata',
    matricula: `${MAT_MARKER}${id}`,
    password: 'Password123',
    confirmPassword: 'Password123',
    consentimiento: true,
    ...overrides,
  };
}

async function login(app: ReturnType<typeof createApp>, usuario: string, password: string) {
  const res = await request(app).post(LOGIN).send({ usuario, password }).expect(200);
  return res.body.data.accessToken as string;
}

/** Registra una solicitud PENDIENTE y devuelve el `productorId` recién creado. */
async function registerPending(
  app: ReturnType<typeof createApp>,
  payload: RegPayload,
): Promise<number> {
  await request(app).post(REGISTER).send(payload).expect(201);
  const usuario = await prisma.usuario.findUnique({
    where: { usuario: payload.email },
    include: { productor: { select: { id: true } } },
  });
  if (!usuario?.productor) throw new Error('registro no persistido');
  return usuario.productor.id;
}

async function cleanup() {
  await prisma.usuario.deleteMany({ where: { usuario: { startsWith: EMAIL_PREFIX } } });
  await prisma.productor.deleteMany({ where: { matricula: { startsWith: MAT_MARKER } } });
}

describe('solicitudes de registro — aprobación/rechazo (integración)', () => {
  const app = createApp();

  beforeAll(async () => {
    loadEnv();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    vi.restoreAllMocks();
  });

  // ─── Aprobación ──────────────────────────────────────────────────────────

  it('ADMIN aprueba → 200, APROBADO, activo=true, auditoría, verificado intacto', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await login(app, 'admin', 'Admin1234!');

    const res = await request(app)
      .post(`${PRODUCERS}/${id}/aprobar`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.message).toBe('Solicitud aprobada');

    const usuario = await prisma.usuario.findUnique({
      where: { usuario: payload.email },
      include: { productor: { select: { verificado: true } } },
    });
    expect(usuario?.estadoRegistro).toBe('APROBADO');
    expect(usuario?.activo).toBe(true);
    expect(usuario?.revisadoEn).toBeInstanceOf(Date);
    expect(usuario?.revisadoPorId).toBeTypeOf('number');
    expect(usuario?.productor?.verificado).toBe(false); // aprobar NO otorga el distintivo
  });

  it('tras aprobar, el productor inicia sesión con la contraseña que definió', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const admin = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${admin}`).expect(200);

    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password }).expect(200);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(res.body.data.user.rol).toBe('PRODUCTOR');
  });

  it('SUPERADMIN puede aprobar', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'superadmin', 'Super1234!');
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);
  });

  it('un PRODUCTOR no puede aprobar (403) ni sin auth (401)', async () => {
    const id = await registerPending(app, validPayload());

    // Productor aprobado con sesión propia.
    const prodPayload = validPayload();
    const prodId = await registerPending(app, prodPayload);
    const admin = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${prodId}/aprobar`).set('Authorization', `Bearer ${admin}`).expect(200);
    const prodToken = await login(app, prodPayload.email, prodPayload.password);

    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${prodToken}`).expect(403);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).expect(401);
  });

  it('aprobación duplicada → 409 (no se aprueba dos veces)', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(409);
  });

  it('aprobaciones concurrentes → exactamente una gana (200) y la otra 409', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    const [a, b] = await Promise.all([
      request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`),
      request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  // ─── Rechazo ───────────────────────────────────────────────────────────────

  it('ADMIN rechaza con motivo → 200, RECHAZADO, activo=false, motivo auditado', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await login(app, 'admin', 'Admin1234!');

    await request(app)
      .post(`${PRODUCERS}/${id}/rechazar`)
      .set('Authorization', `Bearer ${token}`)
      .send({ motivo: 'Matrícula no verificable' })
      .expect(200);

    const usuario = await prisma.usuario.findUnique({ where: { usuario: payload.email } });
    expect(usuario?.estadoRegistro).toBe('RECHAZADO');
    expect(usuario?.activo).toBe(false);
    expect(usuario?.motivoRechazo).toBe('Matrícula no verificable');
    expect(usuario?.revisadoEn).toBeInstanceOf(Date);
  });

  it('rechazo sin motivo → 422', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/rechazar`).set('Authorization', `Bearer ${token}`).send({}).expect(422);
  });

  it('una cuenta rechazada no puede iniciar sesión', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/rechazar`).set('Authorization', `Bearer ${token}`).send({ motivo: 'No corresponde' }).expect(200);

    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password });
    expect(res.status).not.toBe(200);
    expect(res.body?.data?.accessToken).toBeUndefined();
  });

  it('no se puede rechazar una solicitud ya resuelta (aprobada) → 409', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);
    await request(app).post(`${PRODUCERS}/${id}/rechazar`).set('Authorization', `Bearer ${token}`).send({ motivo: 'tarde' }).expect(409);
  });

  // ─── Resolución de rechazo (liberar identidad) ──────────────────────────────

  it('DELETE solicitud rechazada → libera identidad y permite re-registro', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/rechazar`).set('Authorization', `Bearer ${token}`).send({ motivo: 'datos erróneos' }).expect(200);

    await request(app).delete(`${PRODUCERS}/${id}/solicitud`).set('Authorization', `Bearer ${token}`).expect(200);
    expect(await prisma.usuario.findUnique({ where: { usuario: payload.email } })).toBeNull();

    // Re-registro con la misma identidad ahora persiste.
    const again = await registerPending(app, { ...payload, confirmPassword: payload.password });
    expect(again).toBeTypeOf('number');
  });

  it('no se puede eliminar una solicitud no rechazada (pendiente) → 409', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).delete(`${PRODUCERS}/${id}/solicitud`).set('Authorization', `Bearer ${token}`).expect(409);
  });

  // ─── Activación no puede saltear la aprobación ──────────────────────────────

  it('activar (PATCH /:id/activo) una cuenta PENDIENTE → 409 (no saltea aprobación)', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app)
      .patch(`${PRODUCERS}/${id}/activo`)
      .set('Authorization', `Bearer ${token}`)
      .send({ activo: true })
      .expect(409);
  });

  // ─── Listados ────────────────────────────────────────────────────────────

  it('GET /solicitudes?estado=PENDIENTE filtra y busca por DNI/email', async () => {
    const payload = validPayload();
    await registerPending(app, payload);
    const token = await login(app, 'admin', 'Admin1234!');

    const byDni = await request(app)
      .get(`${PRODUCERS}/solicitudes?estado=PENDIENTE&search=${payload.dni}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(byDni.body.data.length).toBeGreaterThanOrEqual(1);
    expect(byDni.body.data.every((p: { usuario: { estadoRegistro: string } }) => p.usuario.estadoRegistro === 'PENDIENTE')).toBe(true);
    expect(byDni.body.data.some((p: { dni: string | null }) => p.dni === payload.dni)).toBe(true);
  });

  it('GET /solicitudes?estado=APROBADO excluye productores previos al autorregistro', async () => {
    const id = await registerPending(app, validPayload());
    const token = await login(app, 'admin', 'Admin1234!');
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);

    const previo = validPayload();
    const usuarioPrevio = await prisma.usuario.create({
      data: {
        usuario: previo.email,
        passwordHash: 'sin-uso',
        rol: 'PRODUCTOR',
        estadoRegistro: 'APROBADO',
        productor: {
          create: {
            slug: `reg-admin-previo-${uniq()}`,
            nombre: previo.nombre,
            apellido: previo.apellido,
            dni: previo.dni,
            matricula: previo.matricula,
          },
        },
      },
      include: { productor: { select: { id: true } } },
    });

    const res = await request(app)
      .get(`${PRODUCERS}/solicitudes?estado=APROBADO`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const ids = res.body.data.map((p: { id: number }) => p.id);
    expect(ids).toContain(id);
    expect(ids).not.toContain(usuarioPrevio.productor?.id);
  });

  it('GET /producers (listado admin) NO incluye solicitudes pendientes', async () => {
    const payload = validPayload();
    await registerPending(app, payload);
    const token = await login(app, 'admin', 'Admin1234!');

    const res = await request(app).get(PRODUCERS).set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body.data.some((p: { dni: string | null }) => p.dni === payload.dni)).toBe(false);
  });
});
