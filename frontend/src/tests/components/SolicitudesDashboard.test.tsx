import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SolicitudesDashboard } from '@/modules/admin/components/SolicitudesDashboard';
import { useSolicitudesPendingStore } from '@/modules/admin/store/solicitudesPendingStore';
import { useAuthStore } from '@/store/authStore';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';
import { makeSolicitudesBackend } from '@/tests/mocks/solicitudes';
import { API_BASE, server } from '@/tests/mocks/server';

// El Modal enfoca su botón de cierre vía requestAnimationFrame; ejecutarlo de forma
// síncrona evita que callbacks de rAF en vuelo roben el foco en tests posteriores.
beforeEach(() => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
  useAuthStore.setState({
    user: { id: 1, usuario: 'admin', rol: 'ADMIN', slug: null },
    accessToken: 'token',
    isAuthenticated: true,
    isInitialized: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useSolicitudesPendingStore.getState().reset();
});

/** El primer match corresponde a la tabla de escritorio (el componente duplica en móvil). */
function clickFirst(buttons: HTMLElement[], user: ReturnType<typeof userEvent.setup>) {
  return user.click(buttons[0]);
}

describe('SolicitudesDashboard', () => {
  it('muestra el estado de carga inicial y luego el listado de pendientes', async () => {
    const pendiente = makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' });
    server.use(...makeSolicitudesBackend([pendiente]).handlers);

    render(<SolicitudesDashboard />);

    expect(screen.getByText(/cargando solicitudes/i)).toBeInTheDocument();
    expect(await screen.findAllByText('Ana Pérez')).not.toHaveLength(0);
  });

  it('cambia entre pendientes, aprobadas y rechazadas consultando por estado', async () => {
    const backend = makeSolicitudesBackend([
      makeSolicitud({ nombre: 'Pen', apellido: 'Diente', usuario: { estadoRegistro: 'PENDIENTE' } }),
      makeSolicitud({ nombre: 'Apro', apellido: 'Bada', usuario: { estadoRegistro: 'APROBADO' } }),
      makeSolicitud({ nombre: 'Rech', apellido: 'Azada', usuario: { estadoRegistro: 'RECHAZADO' } }),
    ]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    expect(await screen.findAllByText('Pen Diente')).not.toHaveLength(0);
    expect(screen.queryByText('Apro Bada')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Aprobadas' }));
    expect(await screen.findAllByText('Apro Bada')).not.toHaveLength(0);
    expect(screen.queryByText('Pen Diente')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rechazadas' }));
    expect(await screen.findAllByText('Rech Azada')).not.toHaveLength(0);
  });

  it('filtra el listado con la búsqueda por texto', async () => {
    const backend = makeSolicitudesBackend([
      makeSolicitud({ nombre: 'Ana', apellido: 'García' }),
      makeSolicitud({ nombre: 'Beto', apellido: 'López' }),
    ]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await screen.findAllByText('Ana García');
    await user.type(screen.getByPlaceholderText(/buscar por nombre/i), 'García');

    expect(screen.getAllByText('Ana García')).not.toHaveLength(0);
    expect(screen.queryByText('Beto López')).not.toBeInTheDocument();
  });

  it('pagina el listado cuando supera el tamaño de página', async () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      makeSolicitud({ nombre: `Prod${i}`, apellido: 'Uno' }),
    );
    server.use(...makeSolicitudesBackend(many).handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await screen.findAllByText('Prod0 Uno');
    // Con pageSize 8, el décimo registro no está en la primera página.
    expect(screen.queryByText('Prod9 Uno')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(await screen.findAllByText('Prod9 Uno')).not.toHaveLength(0);
  });

  it('muestra el estado vacío cuando no hay solicitudes', async () => {
    server.use(...makeSolicitudesBackend([]).handlers);
    render(<SolicitudesDashboard />);
    expect(await screen.findByText('No hay solicitudes pendientes.')).toBeInTheDocument();
  });

  it('muestra el error de carga y permite reintentar', async () => {
    let fail = true;
    const backend = makeSolicitudesBackend([makeSolicitud({ nombre: 'Ana', apellido: 'Ok' })]);
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, () => {
        if (fail) return HttpResponse.json({ data: null, message: 'Error', error: null }, { status: 500 });
        return undefined;
      }),
      ...backend.handlers,
    );
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    const retry = await screen.findByRole('button', { name: /reintentar/i });
    fail = false;
    await user.click(retry);

    expect(await screen.findAllByText('Ana Ok')).not.toHaveLength(0);
  });

  it('abre el detalle de una solicitud', async () => {
    server.use(...makeSolicitudesBackend([makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' })]).handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await clickFirst(await screen.findAllByRole('button', { name: /ver solicitud de ana pérez/i }), user);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('heading', { name: 'Ana Pérez' })).toBeInTheDocument();
  });

  it('abre y cancela el modal de aprobación sin ejecutar la acción', async () => {
    const backend = makeSolicitudesBackend([makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' })]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await clickFirst(await screen.findAllByRole('button', { name: /aprobar solicitud de/i }), user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancelar/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(backend.hits.approve).toBe(0);
  });

  it('aprueba una solicitud y la quita del listado de pendientes', async () => {
    const backend = makeSolicitudesBackend([makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' })]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await clickFirst(await screen.findAllByRole('button', { name: /aprobar solicitud de/i }), user);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /aprobar/i }));

    expect(await screen.findByText(/solicitud aprobada/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument());
    expect(backend.hits.approve).toBe(1);
  });

  it('rechaza una solicitud con motivo y la quita del listado', async () => {
    const backend = makeSolicitudesBackend([makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' })]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await clickFirst(await screen.findAllByRole('button', { name: /rechazar solicitud de/i }), user);
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByLabelText(/motivo del rechazo/i), 'No se pudo verificar la matrícula.');
    await user.click(dialog.getByRole('button', { name: /rechazar solicitud/i }));

    expect(await screen.findByText(/solicitud rechazada/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Ana Pérez')).not.toBeInTheDocument());
    expect(backend.hits.reject).toBe(1);
  });

  it('elimina definitivamente una solicitud rechazada', async () => {
    const backend = makeSolicitudesBackend([
      makeSolicitud({ nombre: 'Rech', apellido: 'Azada', usuario: { estadoRegistro: 'RECHAZADO' } }),
    ]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await user.click(screen.getByRole('button', { name: 'Rechazadas' }));
    await clickFirst(await screen.findAllByRole('button', { name: /eliminar solicitud de/i }), user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /eliminar definitivamente/i }),
    );

    expect(await screen.findByText(/solicitud eliminada/i)).toBeInTheDocument();
    expect(backend.hits.remove).toBe(1);
  });

  it('muestra un error cuando la aprobación falla y no quita la fila', async () => {
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, () =>
        HttpResponse.json({ data: [makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' })], message: 'OK', error: null }),
      ),
      http.post(`${API_BASE}/producers/:id/aprobar`, () =>
        HttpResponse.json({ data: null, message: 'No se pudo aprobar la solicitud.', error: null }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await clickFirst(await screen.findAllByRole('button', { name: /aprobar solicitud de/i }), user);
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /aprobar/i }));

    expect(await within(dialog).findByText(/no se pudo aprobar la solicitud/i)).toBeInTheDocument();
    expect(screen.getAllByText('Ana Pérez')).not.toHaveLength(0);
  });

  it('previene ejecuciones duplicadas de una aprobación en curso', async () => {
    let approveHits = 0;
    server.use(
      http.get(`${API_BASE}/producers/solicitudes`, () =>
        HttpResponse.json({ data: [makeSolicitud({ nombre: 'Ana', apellido: 'Pérez' })], message: 'OK', error: null }),
      ),
      http.post(`${API_BASE}/producers/:id/aprobar`, async () => {
        approveHits += 1;
        await new Promise(() => undefined); // nunca resuelve: mantiene la acción "en curso"
        return HttpResponse.json({ data: null, message: 'OK', error: null });
      }),
    );
    const user = userEvent.setup();
    render(<SolicitudesDashboard />);

    await clickFirst(await screen.findAllByRole('button', { name: /aprobar solicitud de/i }), user);
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: /aprobar/i });
    await user.click(confirm);
    await user.click(confirm);

    expect(approveHits).toBe(1);
  });
});
