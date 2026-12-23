import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';

const BASE = '/api/v1/postulaciones';
const AUTH = '/api/v1/auth';

/**
 * El alta pública de postulaciones fue reemplazada por el autorregistro de
 * productores (POST /auth/register). Esta suite cubre lo que se conserva: la
 * consulta administrativa y la baja (SUPERADMIN) de registros históricos. Las
 * filas se siembran directamente por Prisma (ya no existe el endpoint de alta).
 */

/** Marcador de matrícula para aislar y limpiar las filas creadas por esta suite. */
const MARKER = 'TESTPOST-';

function seedData(overrides: Record<string, unknown> = {}) {
  return {
    nombreCompleto: 'Juan Pérez',
    dni: '30111222',
    telefono: '+54 11 5555-5555',
    matricula: `${MARKER}${Math.random().toString(36).slice(2, 10)}`,
    localidad: 'La Plata',
    situacion: 'PRODUCTOR_NUEVO' as const,
    ...overrides,
  };
}

async function seedPostulacion(overrides: Record<string, unknown> = {}) {
  return prisma.postulacion.create({ data: seedData(overrides) });
}

async function login(app: ReturnType<typeof createApp>, usuario: string, password: string) {
  const res = await request(app).post(`${AUTH}/login`).send({ usuario, password }).expect(200);
  return res.body.data.accessToken as string;
}

async function cleanup() {
  await prisma.postulacion.deleteMany({ where: { matricula: { startsWith: MARKER } } });
}

describe('postulaciones API — gestión administrativa (integración)', () => {
  const app = createApp();

  beforeAll(async () => {
    loadEnv();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
  });

  // ─── El alta pública ya no existe ────────────────────────────────────────────

  it('POST / — el alta pública fue retirada → 404', async () => {
    await request(app).post(BASE).send(seedData()).expect(404);
  });

  // ─── Lectura administrativa (restringida) ────────────────────────────────────

  it('GET / — sin token → 401', async () => {
    const res = await request(app).get(BASE).expect(401);
    expect(res.body.data).toBeNull();
  });

  it('GET / — con token admin → 200 y array de postulaciones', async () => {
    await seedPostulacion();
    const token = await login(app, 'admin', 'Admin1234!');

    const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body.error).toBeNull();
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('GET / — no expone consentedAt ni privacyVersion de filas históricas', async () => {
    const created = await seedPostulacion({ nombreCompleto: 'Postulación histórica', matricula: `${MARKER}hist` });

    const stored = await prisma.postulacion.findUniqueOrThrow({ where: { id: created.id } });
    expect(stored.consentedAt).toBeNull();
    expect(stored.privacyVersion).toBeNull();

    const token = await login(app, 'admin', 'Admin1234!');
    const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`).expect(200);
    const listed = (res.body.data as Array<Record<string, unknown>>).find((row) => row.id === created.id);
    expect(listed?.nombreCompleto).toBe('Postulación histórica');
    expect(listed).not.toHaveProperty('consentedAt');
    expect(listed).not.toHaveProperty('privacyVersion');
  });

  // ─── Eliminación (solo SUPERADMIN) ───────────────────────────────────────────

  it('DELETE /:id — sin token → 401', async () => {
    const res = await request(app).delete(`${BASE}/2147483646`).expect(401);
    expect(res.body.data).toBeNull();
  });

  it('DELETE /:id — PRODUCTOR → 403', async () => {
    const token = await login(app, 'user', 'User1234!');
    const res = await request(app)
      .delete(`${BASE}/2147483646`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.message).toBe('Acceso denegado');
  });

  it('DELETE /:id — ADMIN → 403', async () => {
    const token = await login(app, 'admin', 'Admin1234!');
    const res = await request(app)
      .delete(`${BASE}/2147483646`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.message).toBe('Acceso denegado');
  });

  it('DELETE /:id — SUPERADMIN elimina sólo esa fila aunque compartan DNI', async () => {
    const sharedDni = '30111001';
    const keepRow = await seedPostulacion({ dni: sharedDni });
    const dropRow = await seedPostulacion({ dni: sharedDni });
    const token = await login(app, 'superadmin', 'Super1234!');

    const res = await request(app)
      .delete(`${BASE}/${dropRow.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toEqual({ data: null, message: 'Postulación eliminada', error: null });

    expect(await prisma.postulacion.findUnique({ where: { id: dropRow.id } })).toBeNull();
    expect(await prisma.postulacion.findUnique({ where: { id: keepRow.id } })).not.toBeNull();
  });

  it('DELETE /:id — inexistente con SUPERADMIN → 404 y no 500', async () => {
    const row = await seedPostulacion();
    const token = await login(app, 'superadmin', 'Super1234!');

    await request(app).delete(`${BASE}/${row.id}`).set('Authorization', `Bearer ${token}`).expect(200);

    const res = await request(app)
      .delete(`${BASE}/${row.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    expect(res.body).toEqual({ data: null, message: 'Postulación no encontrada', error: null });
  });

  it('DELETE /:id — id inválido con SUPERADMIN → 422', async () => {
    const token = await login(app, 'superadmin', 'Super1234!');
    for (const id of ['abc', '0', '-1', '1.5']) {
      const res = await request(app)
        .delete(`${BASE}/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(422);
      expect(res.body.message).toBe('Datos de entrada inválidos');
    }
  });
});
