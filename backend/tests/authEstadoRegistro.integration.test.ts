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

const EMAIL_PREFIX = 'reg-auth-test-';
const MAT_MARKER = 'REGAUTH-';

let seq = 0;
function uniq() {
  seq += 1;
  return `${Date.now().toString().slice(-6)}${seq}`;
}

function validPayload(overrides: Record<string, unknown> = {}) {
  const id = uniq();
  return {
    nombre: 'Au',
    apellido: 'Test',
    dni: `7${id.padStart(8, '0').slice(-8)}`.slice(0, 8),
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

async function adminToken(app: ReturnType<typeof createApp>) {
  const res = await request(app).post(LOGIN).send({ usuario: 'admin', password: 'Admin1234!' }).expect(200);
  return res.body.data.accessToken as string;
}

async function registerPending(app: ReturnType<typeof createApp>, payload: ReturnType<typeof validPayload>) {
  await request(app).post(REGISTER).send(payload).expect(201);
  const u = await prisma.usuario.findUnique({
    where: { usuario: payload.email },
    include: { productor: { select: { id: true } } },
  });
  return u!.productor!.id;
}

async function cleanup() {
  await prisma.usuario.deleteMany({ where: { usuario: { startsWith: EMAIL_PREFIX } } });
  await prisma.productor.deleteMany({ where: { matricula: { startsWith: MAT_MARKER } } });
}

describe('login por estado de registro (integración)', () => {
  const app = createApp();

  beforeAll(async () => {
    loadEnv();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    vi.restoreAllMocks();
  });

  it('productor PENDIENTE → 403 pendiente, sin tokens ni cookie', async () => {
    const payload = validPayload();
    await registerPending(app, payload);
    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password }).expect(403);
    expect(res.body.message).toMatch(/pendiente/i);
    expect(res.body.data).toBeNull();
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('productor RECHAZADO → 403 rechazado, sin tokens', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/rechazar`).set('Authorization', `Bearer ${token}`).send({ motivo: 'no corresponde' }).expect(200);

    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password }).expect(403);
    expect(res.body.message).toMatch(/rechaz/i);
    expect(res.body.data).toBeNull();
  });

  it('productor APROBADO + activo → 200 con access token', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);

    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password }).expect(200);
    expect(res.body.data.accessToken).toBeTypeOf('string');
  });

  it('productor APROBADO pero desactivado → 403 desactivada', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const token = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);
    await request(app).patch(`${PRODUCERS}/${id}/activo`).set('Authorization', `Bearer ${token}`).send({ activo: false }).expect(200);

    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password }).expect(403);
    expect(res.body.message).toMatch(/desactiv/i);
  });

  it('contraseña incorrecta sobre cuenta PENDIENTE → 401 genérico (no revela estado)', async () => {
    const payload = validPayload();
    await registerPending(app, payload);
    const res = await request(app).post(LOGIN).send({ usuario: payload.email, password: 'WrongPass123' }).expect(401);
    expect(res.body.message).toBe('Credenciales inválidas');
  });

  it('access token de cuenta aprobada deja de servir si luego se rechaza/desactiva (authenticate)', async () => {
    const payload = validPayload();
    const id = await registerPending(app, payload);
    const admin = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${admin}`).expect(200);
    const login = await request(app).post(LOGIN).send({ usuario: payload.email, password: payload.password }).expect(200);
    const prodToken = login.body.data.accessToken as string;

    // Funciona mientras está aprobado+activo.
    await request(app).get(`${PRODUCERS}/me`).set('Authorization', `Bearer ${prodToken}`).expect(200);

    // Al desactivar, el mismo token ya no accede a recursos protegidos.
    await request(app).patch(`${PRODUCERS}/${id}/activo`).set('Authorization', `Bearer ${admin}`).send({ activo: false }).expect(200);
    await request(app).get(`${PRODUCERS}/me`).set('Authorization', `Bearer ${prodToken}`).expect(401);
  });

  it('compatibilidad: admin/superadmin existentes siguen logueando', async () => {
    await request(app).post(LOGIN).send({ usuario: 'admin', password: 'Admin1234!' }).expect(200);
    await request(app).post(LOGIN).send({ usuario: 'superadmin', password: 'Super1234!' }).expect(200);
  });
});
