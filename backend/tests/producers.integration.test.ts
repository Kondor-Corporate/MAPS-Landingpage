import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';

vi.mock('../src/lib/geocode.js', () => ({
  geocodeAddress: vi.fn(async () => ({ latitud: -34.9214, longitud: -57.9545 })),
  reverseGeocodeCoordinates: vi.fn(async () => null),
}));

const BASE = '/api/v1/producers';
const AUTH = '/api/v1/auth';
const TEST_CIUDAD = 'Calle 7 776, La Plata, Buenos Aires, Argentina';
/** Password individual usada para los productores de test. */
const TEST_PASSWORD = 'Temporal123';

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

async function loginUsuarioPassword(
  app: ReturnType<typeof createApp>,
  usuario: string,
  password: string,
): Promise<string> {
  const res = await request(app).post(`${AUTH}/login`).send({ usuario, password }).expect(200);
  return res.body.data.accessToken as string;
}

/**
 * Siembra un productor APROBADO (el alta manual por `POST /producers` fue retirada;
 * los productores nacen ahora del autorregistro + aprobación). Crea Usuario+Productor
 * directamente para aislar estos tests del flujo de aprobación.
 */
async function seedProducer(
  overrides: {
    email?: string;
    nombre?: string;
    apellido?: string;
    activo?: boolean;
    especialidades?: string[];
  } = {},
): Promise<{ id: number; email: string; usuarioId: number }> {
  const email = (overrides.email ?? uniqueEmail('seed')).toLowerCase();
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);
  const slug = `seed-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const usuario = await prisma.usuario.create({
    data: {
      usuario: email,
      passwordHash,
      rol: 'PRODUCTOR',
      activo: overrides.activo ?? true,
      estadoRegistro: 'APROBADO',
      productor: {
        create: {
          slug,
          nombre: overrides.nombre ?? 'Nuevo',
          apellido: overrides.apellido ?? 'Productor',
          ciudad: TEST_CIUDAD,
          direccion: TEST_CIUDAD,
          latitud: -34.9214,
          longitud: -57.9545,
          ...(overrides.especialidades
            ? { especialidades: JSON.stringify(overrides.especialidades) }
            : {}),
        },
      },
    },
    include: { productor: { select: { id: true } } },
  });
  return { id: usuario.productor!.id, email, usuarioId: usuario.id };
}

describe('producers API (integración)', () => {
  const app = createApp();

  beforeAll(() => {
    loadEnv();
  });

  it('POST / — el alta manual fue retirada → 404', async () => {
    const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    await request(app)
      .post(BASE)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nombre: 'X', apellido: 'Y', email: uniqueEmail('gone'), password: TEST_PASSWORD })
      .expect(404);
  });

  it('GET / — sin token → 401', async () => {
    const res = await request(app).get(BASE).expect(401);
    expect(res.body.message).toBe('Token de acceso requerido');
  });

  it('GET / — con PRODUCTOR → 403', async () => {
    const { email } = await seedProducer({ nombre: 'Forbidden', apellido: 'List' });
    const producerToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);

    const res = await request(app)
      .get(BASE)
      .set('Authorization', `Bearer ${producerToken}`)
      .expect(403);

    expect(res.body.message).toBe('Acceso denegado');
  });

  it('GET / — con ADMIN → 200', async () => {
    const token = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`).expect(200);

    expect(res.body.message).toBe('OK');
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('GET / — con SUPERADMIN → 200', async () => {
    const token = await loginUsuarioPassword(app, 'superadmin', 'Super1234!');
    const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`).expect(200);

    expect(res.body.message).toBe('OK');
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('GET / — la respuesta no expone passwordHash', async () => {
    await seedProducer();
    const token = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`).expect(200);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('PATCH /:id — actualiza datos básicos', async () => {
    const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const { id } = await seedProducer({ nombre: 'Antes', apellido: 'Nombre' });

    const patchRes = await request(app)
      .patch(`${BASE}/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nombre: 'Después' })
      .expect(200);

    expect(patchRes.body.data).toMatchObject({
      id,
      nombre: 'Después',
      apellido: 'Nombre',
    });
  });

  it('PATCH /:id — campo no permitido (whatsapp inexistente en schema admin) se ignora o rechaza', async () => {
    const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const { id } = await seedProducer();
    // `whatsapp` sí es un campo admin válido; probamos uno inexistente para el schema estricto.
    await request(app)
      .patch(`${BASE}/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ campoInexistente: 'x' })
      .expect(422);
  });

  it('desactivar y reactivar no rehabilita access ni refresh anteriores', async () => {
    const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const { id, email } = await seedProducer({ nombre: 'Sesión', apellido: 'Revocada' });

    const agent = request.agent(app);
    const producerLogin = await agent
      .post(`${AUTH}/login`)
      .send({ usuario: email, password: TEST_PASSWORD })
      .expect(200);
    const producerAccessToken = producerLogin.body.data.accessToken as string;
    const loginCookies = producerLogin.headers['set-cookie'] as string[] | string;
    const cookieArr = Array.isArray(loginCookies) ? loginCookies : [loginCookies];
    const refreshCookie = cookieArr.find((cookie) => cookie.startsWith('maps_refresh='));
    const previousRefreshToken = refreshCookie?.split('=')[1].split(';')[0];

    expect(previousRefreshToken).toBeDefined();
    await request(app)
      .get(`${BASE}/me`)
      .set('Authorization', `Bearer ${producerAccessToken}`)
      .expect(200);

    await request(app)
      .patch(`${BASE}/${id}/activo`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activo: false })
      .expect(200);

    await agent.post(`${AUTH}/refresh`).expect(401);
    await request(app)
      .get(`${BASE}/me`)
      .set('Authorization', `Bearer ${producerAccessToken}`)
      .expect(401);

    await request(app)
      .patch(`${BASE}/${id}/activo`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ activo: true })
      .expect(200);

    await request(app)
      .get(`${BASE}/me`)
      .set('Authorization', `Bearer ${producerAccessToken}`)
      .expect(401);
    await request(app)
      .post(`${AUTH}/refresh`)
      .send({ refreshToken: previousRefreshToken })
      .expect(401);

    const newAccessToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);
    await request(app)
      .get(`${BASE}/me`)
      .set('Authorization', `Bearer ${newAccessToken}`)
      .expect(200);
  });

  it('GET /?activo=false — incluye productores inactivos (aprobados)', async () => {
    const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const { email } = await seedProducer({ nombre: 'Inactivo', apellido: 'Lista', activo: false });

    const res = await request(app)
      .get(BASE)
      .query({ activo: 'false' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const emails = (res.body.data as { usuario: { usuario: string } }[]).map((r) =>
      r.usuario.usuario.toLowerCase(),
    );
    expect(emails).toContain(email.toLowerCase());
  });

  it('PATCH /:id — conserva especialidad histórica y rechaza una nueva inventada', async () => {
    const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
    const { id } = await seedProducer();

    await prisma.productor.update({
      where: { id },
      data: { especialidades: JSON.stringify(['legacy-release-test']) },
    });

    await request(app)
      .patch(`${BASE}/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ especialidades: ['legacy-release-test'] })
      .expect(200);

    const rejected = await request(app)
      .patch(`${BASE}/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ especialidades: ['legacy-release-test', 'inventada-nueva'] })
      .expect(422);

    expect(rejected.body.message).toBe('Una o más especialidades no están disponibles');
  });

  // ─── Cambio de contraseña self-service (PATCH /producers/me/password) ─────────

  describe('PATCH /me/password', () => {
    it('productor autenticado cambia su contraseña correctamente', async () => {
      const { email } = await seedProducer();
      const producerToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);

      const res = await request(app)
        .patch(`${BASE}/me/password`)
        .set('Authorization', `Bearer ${producerToken}`)
        .send({
          currentPassword: TEST_PASSWORD,
          newPassword: 'NuevaClave456',
          confirmPassword: 'NuevaClave456',
        })
        .expect(200);

      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
      await request(app)
        .get(`${BASE}/me`)
        .set('Authorization', `Bearer ${producerToken}`)
        .expect(401);
    });

    it('login con la nueva contraseña funciona; con la anterior falla', async () => {
      const { email } = await seedProducer();
      const producerToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);

      await request(app)
        .patch(`${BASE}/me/password`)
        .set('Authorization', `Bearer ${producerToken}`)
        .send({
          currentPassword: TEST_PASSWORD,
          newPassword: 'NuevaClave456',
          confirmPassword: 'NuevaClave456',
        })
        .expect(200);

      await request(app)
        .post(`${AUTH}/login`)
        .send({ usuario: email, password: 'NuevaClave456' })
        .expect(200);

      await request(app)
        .post(`${AUTH}/login`)
        .send({ usuario: email, password: TEST_PASSWORD })
        .expect(401);
    });

    it('contraseña actual incorrecta → 400', async () => {
      const { email } = await seedProducer();
      const producerToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);

      const res = await request(app)
        .patch(`${BASE}/me/password`)
        .set('Authorization', `Bearer ${producerToken}`)
        .send({
          currentPassword: 'Incorrecta123',
          newPassword: 'NuevaClave456',
          confirmPassword: 'NuevaClave456',
        })
        .expect(400);

      expect(res.body.message).toBe('Contraseña actual incorrecta');
    });

    it('nueva contraseña y confirmación no coinciden → 422', async () => {
      const { email } = await seedProducer();
      const producerToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);

      await request(app)
        .patch(`${BASE}/me/password`)
        .set('Authorization', `Bearer ${producerToken}`)
        .send({
          currentPassword: TEST_PASSWORD,
          newPassword: 'NuevaClave456',
          confirmPassword: 'OtraClave789',
        })
        .expect(422);
    });

    it('sin token → 401', async () => {
      await request(app)
        .patch(`${BASE}/me/password`)
        .send({
          currentPassword: TEST_PASSWORD,
          newPassword: 'NuevaClave456',
          confirmPassword: 'NuevaClave456',
        })
        .expect(401);
    });

    it('un ADMIN no puede usar el endpoint self-service de productor', async () => {
      const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
      await request(app)
        .patch(`${BASE}/me/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          currentPassword: 'Admin1234!',
          newPassword: 'NuevaClave456',
          confirmPassword: 'NuevaClave456',
        })
        .expect(403);
    });

    it('un SUPERADMIN no puede usar el endpoint self-service de productor', async () => {
      const superToken = await loginUsuarioPassword(app, 'superadmin', 'Super1234!');
      await request(app)
        .patch(`${BASE}/me/password`)
        .set('Authorization', `Bearer ${superToken}`)
        .send({
          currentPassword: 'Super1234!',
          newPassword: 'NuevaClave456',
          confirmPassword: 'NuevaClave456',
        })
        .expect(403);
    });
  });

  // ─── Restablecimiento administrativo (PATCH /producers/:id/password) ──────────

  describe('PATCH /:id/password', () => {
    it('admin restablece la contraseña sin conocer la actual', async () => {
      const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
      const { id } = await seedProducer();

      const res = await request(app)
        .patch(`${BASE}/${id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'Reseteada789', confirmPassword: 'Reseteada789' })
        .expect(200);

      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    });

    it('login con la contraseña reseteada funciona; con la anterior falla (sesión revocada)', async () => {
      const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
      const { id, email } = await seedProducer();

      const agent = request.agent(app);
      const producerLogin = await agent
        .post(`${AUTH}/login`)
        .send({ usuario: email, password: TEST_PASSWORD })
        .expect(200);
      const producerAccessToken = producerLogin.body.data.accessToken as string;

      await request(app)
        .patch(`${BASE}/${id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'Reseteada789', confirmPassword: 'Reseteada789' })
        .expect(200);

      // La sesión (refresh token) previa queda revocada.
      await agent.post(`${AUTH}/refresh`).expect(401);
      await request(app)
        .get(`${BASE}/me`)
        .set('Authorization', `Bearer ${producerAccessToken}`)
        .expect(401);

      await request(app)
        .post(`${AUTH}/login`)
        .send({ usuario: email, password: 'Reseteada789' })
        .expect(200);

      await request(app)
        .post(`${AUTH}/login`)
        .send({ usuario: email, password: TEST_PASSWORD })
        .expect(401);
    });

    it('usuario PRODUCTOR no puede usar el endpoint admin de reset → 403', async () => {
      const { id, email } = await seedProducer();
      const producerToken = await loginUsuarioPassword(app, email, TEST_PASSWORD);

      await request(app)
        .patch(`${BASE}/${id}/password`)
        .set('Authorization', `Bearer ${producerToken}`)
        .send({ newPassword: 'Reseteada789', confirmPassword: 'Reseteada789' })
        .expect(403);
    });

    it('sin token → 401', async () => {
      await request(app)
        .patch(`${BASE}/1/password`)
        .send({ newPassword: 'Reseteada789', confirmPassword: 'Reseteada789' })
        .expect(401);
    });

    it('productor inexistente → 404', async () => {
      const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
      await request(app)
        .patch(`${BASE}/999999999/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'Reseteada789', confirmPassword: 'Reseteada789' })
        .expect(404);
    });

    it('password débil o sin coincidencia → 422', async () => {
      const adminToken = await loginUsuarioPassword(app, 'admin', 'Admin1234!');
      const { id } = await seedProducer();

      await request(app)
        .patch(`${BASE}/${id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'debil', confirmPassword: 'debil' })
        .expect(422);

      await request(app)
        .patch(`${BASE}/${id}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'Reseteada789', confirmPassword: 'Distinta123' })
        .expect(422);
    });
  });
});
