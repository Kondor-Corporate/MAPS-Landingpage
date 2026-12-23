import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { producersService } from '../src/services/producers.service.js';

vi.mock('../src/lib/geocode.js', () => ({
  geocodeAddress: vi.fn(async (query: string) => {
    if (query.includes('INVALID_ADDRESS_XYZ')) return null;
    return { latitud: -34.9214, longitud: -57.9545 };
  }),
  reverseGeocodeCoordinates: vi.fn(async () => null),
}));

const BASE = '/api/v1';
const AUTH = `${BASE}/auth`;
const PRODUCERS = `${BASE}/producers`;

async function loginAdmin(agent: ReturnType<typeof request.agent>) {
  const res = await agent
    .post(`${AUTH}/login`)
    .send({ usuario: 'admin', password: 'Admin1234!' })
    .expect(200);
  return res.body.data.accessToken as string;
}

/**
 * Siembra un productor APROBADO + activo vía Prisma (el alta manual por
 * `POST /producers` fue retirada). Permite fijar dirección y coordenadas iniciales
 * para los tests de mapa/coordenadas.
 */
async function seedProducer(
  overrides: {
    nombre?: string;
    apellido?: string;
    direccion?: string;
    latitud?: number | null;
    longitud?: number | null;
  } = {},
): Promise<{ id: number; slug: string }> {
  const passwordHash = await bcrypt.hash('Temporal123', 10);
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const slug = `map-${unique}`;
  const direccion = overrides.direccion ?? 'Calle 7 776, La Plata, Buenos Aires, Argentina';
  const usuario = await prisma.usuario.create({
    data: {
      usuario: `map-${unique}@example.com`,
      passwordHash,
      rol: 'PRODUCTOR',
      activo: true,
      estadoRegistro: 'APROBADO',
      productor: {
        create: {
          slug,
          nombre: overrides.nombre ?? 'Test',
          apellido: overrides.apellido ?? 'Mapa',
          ciudad: direccion,
          direccion,
          latitud: overrides.latitud === undefined ? -34.9214 : overrides.latitud,
          longitud: overrides.longitud === undefined ? -57.9545 : overrides.longitud,
        },
      },
    },
    include: { productor: { select: { id: true, slug: true } } },
  });
  return { id: usuario.productor!.id, slug: usuario.productor!.slug };
}

describe('producers map API', () => {
  const app = createApp();

  beforeAll(() => {
    loadEnv();
  });

  it('GET /producers/map — público sin token', async () => {
    const res = await request(app).get(`${PRODUCERS}/map`).expect(200);

    expect(res.body.error).toBeNull();
    expect(Array.isArray(res.body.data.producers)).toBe(true);

    const carlos = res.body.data.producers.find(
      (p: { slug: string }) => p.slug === 'carlos-rodriguez',
    );
    expect(carlos).toBeTruthy();
    expect(carlos).toMatchObject({
      slug: 'carlos-rodriguez',
      latitud: expect.any(Number),
      longitud: expect.any(Number),
    });
    expect(carlos).not.toHaveProperty('email');
    expect(carlos).not.toHaveProperty('id');
    expect(carlos).not.toHaveProperty('dni');
  });

  it('un productor aprobado con coordenadas aparece en el mapa sin datos sensibles', async () => {
    const { slug } = await seedProducer();

    const mapRes = await request(app).get(`${PRODUCERS}/map`).expect(200);
    const created = mapRes.body.data.producers.find((p: { slug: string }) => p.slug === slug);
    expect(created).toBeTruthy();
    expect(created).toMatchObject({ latitud: -34.9214, longitud: -57.9545 });
    expect(created).not.toHaveProperty('email');
    expect(created).not.toHaveProperty('id');
    expect(created).not.toHaveProperty('dni');
  });

  it('PATCH /producers/:id — reemplaza dirección y coordenadas anteriores', async () => {
    const agent = request.agent(app);
    const adminToken = await loginAdmin(agent);
    const { id } = await seedProducer();

    const updated = await agent
      .patch(`${PRODUCERS}/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        direccion: 'Av. 13 900, La Plata, Buenos Aires, Argentina',
        latitud: -34.93001,
        longitud: -57.96002,
      })
      .expect(200);

    expect(updated.body.data).toMatchObject({
      direccion: 'Av. 13 900, La Plata, Buenos Aires, Argentina',
      ciudad: 'Av. 13 900, La Plata, Buenos Aires, Argentina',
      latitud: -34.93001,
      longitud: -57.96002,
    });
  });
});

describe('D3B — coordinate integrity (Fase 3A)', () => {
  const app = createApp();

  beforeAll(() => {
    loadEnv();
  });

  it('producersService.update — rechaza coords fuera de rango (bypass Zod)', async () => {
    const { id } = await seedProducer();

    const before = await prisma.productor.findUnique({
      where: { id },
      select: { latitud: true, longitud: true },
    });

    await expect(
      producersService.update(id, { latitud: 91, longitud: -58 }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: 'Las coordenadas están fuera de rango',
    });

    const after = await prisma.productor.findUnique({
      where: { id },
      select: { latitud: true, longitud: true },
    });
    expect(after).toEqual(before);
  });

  it('un productor con coordenadas (0,0) aparece en el mapa', async () => {
    const { slug } = await seedProducer({ latitud: 0, longitud: 0 });

    const mapRes = await request(app).get(`${PRODUCERS}/map`).expect(200);
    const onMap = mapRes.body.data.producers.find((p: { slug: string }) => p.slug === slug);
    expect(onMap).toBeTruthy();
    expect(onMap).toMatchObject({ latitud: 0, longitud: 0 });
  });

  describe('legacy coords defensivos en DTOs y mapa', () => {
    let producerId: number;
    let producerSlug: string;

    beforeAll(async () => {
      const seeded = await seedProducer({ nombre: 'Legacy', apellido: 'Coords' });
      producerId = seeded.id;
      producerSlug = seeded.slug;
    });

    async function fetchAdminCoords(agent: ReturnType<typeof request.agent>, adminToken: string) {
      const res = await agent
        .get(`${PRODUCERS}/${producerId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      return {
        latitud: res.body.data.latitud as number | null,
        longitud: res.body.data.longitud as number | null,
      };
    }

    async function fetchPublicCoords() {
      const res = await request(app).get(`${PRODUCERS}/by-slug/${producerSlug}`).expect(200);
      return {
        latitud: res.body.data.profile.latitud as number | null,
        longitud: res.body.data.profile.longitud as number | null,
      };
    }

    it('latitud fuera de rango — DTOs null/null y excluido del mapa', async () => {
      await prisma.productor.update({
        where: { id: producerId },
        data: { latitud: 120, longitud: -58 },
      });

      const agent = request.agent(app);
      const adminToken = await loginAdmin(agent);

      expect(await fetchAdminCoords(agent, adminToken)).toEqual({ latitud: null, longitud: null });
      expect(await fetchPublicCoords()).toEqual({ latitud: null, longitud: null });

      const mapRes = await request(app).get(`${PRODUCERS}/map`).expect(200);
      const onMap = mapRes.body.data.producers.find(
        (p: { slug: string }) => p.slug === producerSlug,
      );
      expect(onMap).toBeFalsy();
    });

    it('coordenada faltante — DTOs null/null y excluido del mapa', async () => {
      await prisma.productor.update({
        where: { id: producerId },
        data: { latitud: -34, longitud: null },
      });

      const agent = request.agent(app);
      const adminToken = await loginAdmin(agent);

      expect(await fetchAdminCoords(agent, adminToken)).toEqual({ latitud: null, longitud: null });
      expect(await fetchPublicCoords()).toEqual({ latitud: null, longitud: null });

      const mapRes = await request(app).get(`${PRODUCERS}/map`).expect(200);
      const onMap = mapRes.body.data.producers.find(
        (p: { slug: string }) => p.slug === producerSlug,
      );
      expect(onMap).toBeFalsy();
    });

    it('boundaries ±90/±180 — DTOs preservan valores e incluido en mapa', async () => {
      await prisma.productor.update({
        where: { id: producerId },
        data: { latitud: 90, longitud: 180 },
      });

      const agent = request.agent(app);
      const adminToken = await loginAdmin(agent);

      expect(await fetchAdminCoords(agent, adminToken)).toEqual({ latitud: 90, longitud: 180 });
      expect(await fetchPublicCoords()).toEqual({ latitud: 90, longitud: 180 });

      const mapRes = await request(app).get(`${PRODUCERS}/map`).expect(200);
      const onMap = mapRes.body.data.producers.find(
        (p: { slug: string }) => p.slug === producerSlug,
      );
      expect(onMap).toMatchObject({ latitud: 90, longitud: 180 });
    });

    it('longitud fuera de rango — excluido del mapa', async () => {
      await prisma.productor.update({
        where: { id: producerId },
        data: { latitud: -34, longitud: 200 },
      });

      const mapRes = await request(app).get(`${PRODUCERS}/map`).expect(200);
      const onMap = mapRes.body.data.producers.find(
        (p: { slug: string }) => p.slug === producerSlug,
      );
      expect(onMap).toBeFalsy();
    });
  });
});
