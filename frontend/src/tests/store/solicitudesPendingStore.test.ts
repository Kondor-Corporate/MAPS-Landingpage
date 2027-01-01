import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSolicitudesPendingStore } from '@/modules/admin/store/solicitudesPendingStore';
import { useAuthStore } from '@/store/authStore';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';
import { API_BASE, server } from '@/tests/mocks/server';

function setRol(rol: 'ADMIN' | 'SUPERADMIN' | 'PRODUCTOR' | null, id = 1) {
  useAuthStore.setState({
    user: rol ? { id, usuario: 'u', rol, slug: null } : null,
    accessToken: rol ? 'token' : null,
    isAuthenticated: rol != null,
    isInitialized: true,
  });
}

const store = () => useSolicitudesPendingStore.getState();

function pendingRows(n: number) {
  return Array.from({ length: n }, () => makeSolicitud({ usuario: { estadoRegistro: 'PENDIENTE' } }));
}

function listHandler(rows: ReturnType<typeof pendingRows>) {
  return http.get(`${API_BASE}/producers/solicitudes`, () =>
    HttpResponse.json({ data: rows, message: 'OK', error: null }),
  );
}

beforeEach(() => {
  store().reset();
});

afterEach(() => {
  store().reset();
});

describe('solicitudesPendingStore', () => {
  it('parte en 0 y sin cargar tras reset', () => {
    expect(store().count).toBe(0);
    expect(store().loaded).toBe(false);
  });

  it('refresh de un ADMIN fija el contador con el total del backend', async () => {
    setRol('ADMIN');
    server.use(listHandler(pendingRows(3)));

    await store().refresh();

    expect(store().count).toBe(3);
    expect(store().loaded).toBe(true);
  });

  it('refresh de un PRODUCTOR no consulta y deja el contador en 0', async () => {
    setRol('PRODUCTOR');
    // No se registra handler: si consultara, MSW fallaría (onUnhandledRequest: 'error').
    await store().refresh();

    expect(store().count).toBe(0);
    expect(store().loaded).toBe(true);
  });

  it('setCount fija un total conocido sin consultar', () => {
    store().setCount(5);
    expect(store().count).toBe(5);
    expect(store().loaded).toBe(true);
  });

  it('un refresh fallido es silencioso y conserva el contador', async () => {
    setRol('ADMIN');
    store().setCount(4);
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, () =>
        HttpResponse.json({ data: null, message: 'Error', error: null }, { status: 500 }),
      ),
    );

    await expect(store().refresh()).resolves.toBeUndefined();
    expect(store().count).toBe(4);
  });

  it('descarta una respuesta antigua si llega después de una escritura más nueva', async () => {
    setRol('ADMIN');
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, async () => {
        await gate;
        return HttpResponse.json({ data: pendingRows(3), message: 'OK', error: null });
      }),
    );

    const inFlight = store().refresh();
    // Mientras la respuesta está en vuelo, una escritura más nueva fija 99.
    store().setCount(99);
    release();
    await inFlight;

    expect(store().count).toBe(99);
  });

  it('se reinicia al cambiar de usuario (cierre de sesión)', () => {
    setRol('ADMIN', 1);
    store().setCount(3);
    expect(store().count).toBe(3);

    setRol(null); // logout → cambia la identidad
    expect(store().count).toBe(0);
    expect(store().loaded).toBe(false);
  });
});
