import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { Mock } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { REGISTRO_PRIVACY_VERSION } from '../src/constants/registroPrivacy.js';
import { geocodeAddress } from '../src/lib/geocode.js';
import { prisma } from '../src/lib/prisma.js';

vi.mock('../src/lib/geocode.js', () => ({
  geocodeAddress: vi.fn(async () => ({ latitud: -34.9214, longitud: -57.9545 })),
}));

const BASE = '/api/v1/auth/register';
const AUTH = '/api/v1/auth';

/** Prefijos para aislar y limpiar las filas creadas por esta suite. */
const EMAIL_PREFIX = 'reg-test-';
const MAT_MARKER = 'REGTEST-';

let seq = 0;
function uniq() {
  seq += 1;
  return `${Date.now().toString().slice(-6)}${seq}`;
}

function validPayload(overrides: Record<string, unknown> = {}) {
  const id = uniq();
  return {
    nombre: 'Ana',
    apellido: 'García',
    dni: `9${id.padStart(8, '0').slice(-8)}`.slice(0, 8),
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

async function cleanup() {
  await prisma.usuario.deleteMany({ where: { usuario: { startsWith: EMAIL_PREFIX } } });
  // Por si algún Productor quedara sin su Usuario (no debería, por la transacción).
  await prisma.productor.deleteMany({ where: { matricula: { startsWith: MAT_MARKER } } });
}

const GENERIC_MESSAGE =
  'Tu solicitud de registro fue recibida. Nuestro equipo revisará tus datos antes de habilitar tu acceso a la plataforma.';

describe('autorregistro de productores (integración)', () => {
  const app = createApp();

  beforeAll(async () => {
    loadEnv();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    vi.restoreAllMocks();
  });

  it('POST /auth/register — válido → 201 y persiste Usuario PENDIENTE/inactivo + Productor', async () => {
    const payload = validPayload();
    const res = await request(app).post(BASE).send(payload).expect(201);

    expect(res.body).toEqual({ data: null, message: GENERIC_MESSAGE, error: null });
    // No inicia sesión: ni tokens ni cookie de sesión.
    expect(res.body.data).toBeNull();
    expect(res.headers['set-cookie']).toBeUndefined();

    const usuario = await prisma.usuario.findUnique({
      where: { usuario: payload.email },
      include: { productor: true },
    });
    expect(usuario).not.toBeNull();
    expect(usuario?.rol).toBe('PRODUCTOR');
    expect(usuario?.activo).toBe(false);
    expect(usuario?.estadoRegistro).toBe('PENDIENTE');
    expect(usuario?.consentedAt).toBeInstanceOf(Date);
    expect(usuario?.privacyVersion).toBe(REGISTRO_PRIVACY_VERSION);
    expect(usuario?.productor?.dni).toBe(payload.dni);
    expect(usuario?.productor?.matricula).toBe(payload.matricula);
    expect(usuario?.productor?.verificado).toBe(false);
    expect(usuario?.productor?.latitud).toBeCloseTo(-34.9214, 3);
  });

  it('no permite iniciar sesión mientras el registro está PENDIENTE', async () => {
    const payload = validPayload();
    await request(app).post(BASE).send(payload).expect(201);

    const res = await request(app)
      .post(`${AUTH}/login`)
      .send({ usuario: payload.email, password: payload.password });
    expect(res.status).not.toBe(200);
    expect(res.body?.data?.accessToken).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('honeypot (website con valor) → 201 genérico y NO persiste', async () => {
    const payload = validPayload({ website: 'http://spam.example' });
    const res = await request(app).post(BASE).send(payload).expect(201);
    expect(res.body.message).toBe(GENERIC_MESSAGE);

    const usuario = await prisma.usuario.findUnique({ where: { usuario: payload.email } });
    expect(usuario).toBeNull();
  });

  it('email duplicado → 201 genérico y no crea un segundo registro (anti-enumeración)', async () => {
    const payload = validPayload();
    await request(app).post(BASE).send(payload).expect(201);

    const dup = validPayload({ email: payload.email });
    const res = await request(app).post(BASE).send(dup).expect(201);
    expect(res.body.message).toBe(GENERIC_MESSAGE);

    const rows = await prisma.usuario.findMany({ where: { usuario: payload.email } });
    expect(rows).toHaveLength(1);
    // Tampoco se filtró el Productor del segundo intento (su matrícula no existe).
    const second = await prisma.productor.findFirst({ where: { matricula: dup.matricula } });
    expect(second).toBeNull();
  });

  it('DNI duplicado → 201 genérico y no persiste el segundo', async () => {
    const first = validPayload();
    await request(app).post(BASE).send(first).expect(201);

    const dup = validPayload({ dni: first.dni });
    await request(app).post(BASE).send(dup).expect(201);

    const rows = await prisma.productor.findMany({ where: { dni: first.dni } });
    expect(rows).toHaveLength(1);
  });

  it('matrícula duplicada → 201 genérico y no persiste el segundo', async () => {
    const first = validPayload();
    await request(app).post(BASE).send(first).expect(201);

    const dup = validPayload({ matricula: first.matricula });
    await request(app).post(BASE).send(dup).expect(201);

    const rows = await prisma.productor.findMany({ where: { matricula: first.matricula } });
    expect(rows).toHaveLength(1);
  });

  it('contraseña débil → 422', async () => {
    await request(app).post(BASE).send(validPayload({ password: 'abc', confirmPassword: 'abc' })).expect(422);
  });

  it('confirmación de contraseña no coincide → 422', async () => {
    await request(app)
      .post(BASE)
      .send(validPayload({ confirmPassword: 'Different123' }))
      .expect(422);
  });

  it('sin consentimiento → 422', async () => {
    await request(app).post(BASE).send(validPayload({ consentimiento: false })).expect(422);
    const { consentimiento: _omit, ...withoutConsent } = validPayload();
    await request(app).post(BASE).send(withoutConsent).expect(422);
  });

  it('mass-assignment: rol/activo/estadoRegistro/verificado → 422 (schema estricto)', async () => {
    await request(app).post(BASE).send(validPayload({ rol: 'ADMIN' })).expect(422);
    await request(app).post(BASE).send(validPayload({ activo: true })).expect(422);
    await request(app).post(BASE).send(validPayload({ estadoRegistro: 'APROBADO' })).expect(422);
    await request(app).post(BASE).send(validPayload({ verificado: true })).expect(422);
  });

  it('dirección no geocodificable → 400 y no deja Usuario huérfano (integridad)', async () => {
    (geocodeAddress as unknown as Mock).mockResolvedValueOnce(null);
    const payload = validPayload();
    await request(app).post(BASE).send(payload).expect(400);

    const usuario = await prisma.usuario.findUnique({ where: { usuario: payload.email } });
    expect(usuario).toBeNull();
  });

  it('registros concurrentes con la misma identidad → exactamente una fila', async () => {
    const payload = validPayload();
    const dup = { ...validPayload(), email: payload.email, dni: payload.dni, matricula: payload.matricula };
    const [a, b] = await Promise.all([
      request(app).post(BASE).send(payload),
      request(app).post(BASE).send(dup),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);

    const rows = await prisma.usuario.findMany({ where: { usuario: payload.email } });
    expect(rows).toHaveLength(1);
  });
});
