import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSolicitudesPendingCount } from '@/modules/admin/hooks/useSolicitudesPendingCount';
import { useSolicitudesPendingStore } from '@/modules/admin/store/solicitudesPendingStore';
import { useAuthStore, type Rol } from '@/store/authStore';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';
import { API_BASE, server } from '@/tests/mocks/server';

function setRol(rol: Rol) {
  useAuthStore.setState({
    user: { id: 1, usuario: 'u', rol, slug: null },
    accessToken: 'token',
    isAuthenticated: true,
    isInitialized: true,
  });
}

function wrapper({ children }: { children: ReactNode }) {
  return <MemoryRouter>{children}</MemoryRouter>;
}

function pendingHandler(n: number) {
  return http.get(`${API_BASE}/producers/solicitudes`, () =>
    HttpResponse.json({
      data: Array.from({ length: n }, () => makeSolicitud({ usuario: { estadoRegistro: 'PENDIENTE' } })),
      message: 'OK',
      error: null,
    }),
  );
}

beforeEach(() => {
  useSolicitudesPendingStore.getState().reset();
});

afterEach(() => {
  useSolicitudesPendingStore.getState().reset();
});

describe('useSolicitudesPendingCount', () => {
  it('un ADMIN obtiene el contador cargado al montar', async () => {
    setRol('ADMIN');
    server.use(pendingHandler(2));

    const { result } = renderHook(() => useSolicitudesPendingCount(), { wrapper });

    await waitFor(() => expect(result.current).toBe(2));
  });

  it('un PRODUCTOR siempre obtiene 0 (restricción de rol)', async () => {
    setRol('PRODUCTOR');
    // Aunque el store tuviera un valor, el hook lo oculta para roles sin permiso.
    useSolicitudesPendingStore.getState().setCount(7);

    const { result } = renderHook(() => useSolicitudesPendingCount(), { wrapper });

    await waitFor(() => expect(result.current).toBe(0));
  });

  it('refleja el store compartido entre consumidores (fuente única de verdad)', async () => {
    setRol('ADMIN');
    server.use(pendingHandler(2));

    const { result } = renderHook(() => useSolicitudesPendingCount(), { wrapper });
    await waitFor(() => expect(result.current).toBe(2));

    // Una escritura externa en el store (p. ej. desde el dashboard) se refleja de inmediato.
    useSolicitudesPendingStore.getState().setCount(1);
    await waitFor(() => expect(result.current).toBe(1));
  });
});
