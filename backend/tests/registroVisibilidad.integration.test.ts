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

const EMAIL_PREFIX = 'reg-vis-test-';
const MAT_MARKER = 'REGVIS-';

let seq = 0;
function uniq() {
  seq += 1;
  return `${Date.now().toString().slice(-6)}${seq}`;
}

function validPayload(overrides: Record<string, unknown> = {}) {
  const id = uniq();
  return {
    nombre: 'Vis',
    apellido: `Prod${id}`,
    dni: `6${id.padStart(8, '0').slice(-8)}`.slice(0, 8),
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
    include: { productor: { select: { id: true, slug: true } } },
  });
  return { id: u!.productor!.id, slug: u!.productor!.slug };
}

async function mapSlugs(app: ReturnType<typeof createApp>): Promise<string[]> {
  const res = await request(app).get(`${PRODUCERS}/map`).expect(200);
  return (res.body.data.producers as { slug: string }[]).map((p) => p.slug);
}

async function cleanup() {
  await prisma.usuario.deleteMany({ where: { usuario: { startsWith: EMAIL_PREFIX } } });
  await prisma.productor.deleteMany({ where: { matricula: { startsWith: MAT_MARKER } } });
}

describe('visibilidad pública por estado de registro (integración)', () => {
  const app = createApp();

  beforeAll(async () => {
    loadEnv();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    vi.restoreAllMocks();
  });

  it('PENDIENTE no aparece en el mapa ni es accesible por slug (404)', async () => {
    const payload = validPayload();
    const { slug } = await registerPending(app, payload);
    expect(await mapSlugs(app)).not.toContain(slug);
    await request(app).get(`${PRODUCERS}/by-slug/${slug}`).expect(404);
  });

  it('RECHAZADO no aparece en el mapa ni por slug (404)', async () => {
    const payload = validPayload();
    const { id, slug } = await registerPending(app, payload);
    const token = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/rechazar`).set('Authorization', `Bearer ${token}`).send({ motivo: 'no corresponde' }).expect(200);
    expect(await mapSlugs(app)).not.toContain(slug);
    await request(app).get(`${PRODUCERS}/by-slug/${slug}`).expect(404);
  });

  it('APROBADO+activo es visible; al desactivarlo deja de serlo', async () => {
    const payload = validPayload();
    const { id, slug } = await registerPending(app, payload);
    const token = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);

    expect(await mapSlugs(app)).toContain(slug);
    await request(app).get(`${PRODUCERS}/by-slug/${slug}`).expect(200);

    await request(app).patch(`${PRODUCERS}/${id}/activo`).set('Authorization', `Bearer ${token}`).send({ activo: false }).expect(200);
    expect(await mapSlugs(app)).not.toContain(slug);
    await request(app).get(`${PRODUCERS}/by-slug/${slug}`).expect(404);
  });

  it('el perfil público por slug no expone DNI ni email', async () => {
    const payload = validPayload();
    const { id, slug } = await registerPending(app, payload);
    const token = await adminToken(app);
    await request(app).post(`${PRODUCERS}/${id}/aprobar`).set('Authorization', `Bearer ${token}`).expect(200);

    const res = await request(app).get(`${PRODUCERS}/by-slug/${slug}`).expect(200);
    const profile = res.body.data.profile as Record<string, unknown>;
    expect(profile.dni).toBeUndefined();
    expect(profile.email).toBeUndefined();
    expect(profile.id).toBeUndefined();
  });
});
