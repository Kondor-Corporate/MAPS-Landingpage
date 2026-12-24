import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAdminSolicitudes } from '@/modules/admin/hooks/useAdminSolicitudes';
import { useSolicitudesPendingStore } from '@/modules/admin/store/solicitudesPendingStore';
import { useAuthStore } from '@/store/authStore';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';
import { makeSolicitudesBackend } from '@/tests/mocks/solicitudes';
import { API_BASE, server } from '@/tests/mocks/server';

const pendingCount = () => useSolicitudesPendingStore.getState().count;

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 1, usuario: 'admin', rol: 'ADMIN', slug: null },
    accessToken: 'token',
    isAuthenticated: true,
    isInitialized: true,
  });
  useSolicitudesPendingStore.getState().reset();
});

afterEach(() => {
  useSolicitudesPendingStore.getState().reset();
});

describe('useAdminSolicitudes', () => {
  it('carga el listado por estado y publica el total de pendientes en el store', async () => {
    server.use(
      ...makeSolicitudesBackend([
        makeSolicitud({ id: 1, usuario: { estadoRegistro: 'PENDIENTE' } }),
        makeSolicitud({ id: 2, usuario: { estadoRegistro: 'PENDIENTE' } }),
      ]).handlers,
    );

    const { result } = renderHook(() => useAdminSolicitudes('PENDIENTE'));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toHaveLength(2);
    expect(pendingCount()).toBe(2);
  });

  it('decrementa el contador tras aprobar una solicitud', async () => {
    server.use(
      ...makeSolicitudesBackend([
        makeSolicitud({ id: 1, usuario: { estadoRegistro: 'PENDIENTE' } }),
        makeSolicitud({ id: 2, usuario: { estadoRegistro: 'PENDIENTE' } }),
      ]).handlers,
    );

    const { result } = renderHook(() => useAdminSolicitudes('PENDIENTE'));
    await waitFor(() => expect(pendingCount()).toBe(2));

    await act(async () => {
      await result.current.approve(1);
    });

    expect(result.current.data).toHaveLength(1);
    expect(pendingCount()).toBe(1);
  });

  it('decrementa el contador tras rechazar una solicitud', async () => {
    server.use(
      ...makeSolicitudesBackend([
        makeSolicitud({ id: 1, usuario: { estadoRegistro: 'PENDIENTE' } }),
        makeSolicitud({ id: 2, usuario: { estadoRegistro: 'PENDIENTE' } }),
      ]).handlers,
    );

    const { result } = renderHook(() => useAdminSolicitudes('PENDIENTE'));
    await waitFor(() => expect(pendingCount()).toBe(2));

    await act(async () => {
      await result.current.reject(1, 'Motivo válido');
    });

    expect(pendingCount()).toBe(1);
  });

  it('eliminar una solicitud RECHAZADA no toca el contador de pendientes', async () => {
    server.use(
      ...makeSolicitudesBackend([
        makeSolicitud({ id: 9, usuario: { estadoRegistro: 'RECHAZADO' } }),
      ]).handlers,
    );
    // Hay 3 pendientes conocidos por otra vista; el filtro RECHAZADO no debe alterarlo.
    useSolicitudesPendingStore.getState().setCount(3);

    const { result } = renderHook(() => useAdminSolicitudes('RECHAZADO'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(pendingCount()).toBe(3);

    await act(async () => {
      await result.current.remove(9);
    });

    expect(result.current.data).toHaveLength(0);
    expect(pendingCount()).toBe(3);
  });

  it('una aprobación fallida conserva el contador y propaga el error', async () => {
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, () =>
        HttpResponse.json(
          {
            data: [
              makeSolicitud({ id: 1, usuario: { estadoRegistro: 'PENDIENTE' } }),
              makeSolicitud({ id: 2, usuario: { estadoRegistro: 'PENDIENTE' } }),
            ],
            message: 'OK',
            error: null,
          },
        ),
      ),
      http.post(`${API_BASE}/producers/:id/aprobar`, () =>
        HttpResponse.json({ data: null, message: 'Conflicto', error: null }, { status: 409 }),
      ),
    );

    const { result } = renderHook(() => useAdminSolicitudes('PENDIENTE'));
    await waitFor(() => expect(pendingCount()).toBe(2));

    await expect(
      act(async () => {
        await result.current.approve(1);
      }),
    ).rejects.toBeTruthy();

    expect(pendingCount()).toBe(2);
  });

  it('expone el error de carga sin romper', async () => {
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, () =>
        HttpResponse.json({ data: null, message: 'Error', error: null }, { status: 500 }),
      ),
    );

    const { result } = renderHook(() => useAdminSolicitudes('PENDIENTE'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeTruthy();
    expect(result.current.data).toEqual([]);
  });
});
