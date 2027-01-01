import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSidebar, SidebarLink } from '@/shared/layouts/AppSidebar';
import { SolicitudesDashboard } from '@/modules/admin/components/SolicitudesDashboard';
import { useSolicitudesPendingStore } from '@/modules/admin/store/solicitudesPendingStore';
import type { SidebarItem } from '@/shared/constants/sidebarItems';
import { useAuthStore, type Rol } from '@/store/authStore';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';
import { makeSolicitudesBackend } from '@/tests/mocks/solicitudes';
import { server } from '@/tests/mocks/server';

// El Modal enfoca su botón de cierre vía requestAnimationFrame; ejecutarlo de forma
// síncrona evita que callbacks de rAF en vuelo roben el foco en tests posteriores.
beforeEach(() => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useSolicitudesPendingStore.getState().reset();
});

function setRol(rol: Rol) {
  useAuthStore.setState({
    user: { id: 1, usuario: 'admin', rol, slug: null },
    accessToken: 'token',
    isAuthenticated: true,
    isInitialized: true,
  });
}

/** Renderiza dashboard + sidebar bajo el mismo árbol, como en la app real. */
function renderAdminShell() {
  return render(
    <MemoryRouter initialEntries={['/admin/solicitudes']}>
      <AppSidebar />
      <SolicitudesDashboard />
    </MemoryRouter>,
  );
}

function clickFirst(buttons: HTMLElement[], user: ReturnType<typeof userEvent.setup>) {
  return user.click(buttons[0]);
}

describe('Sincronización del contador de solicitudes (regresión PR #94)', () => {
  it('actualiza el badge del sidebar al resolver solicitudes sin cambiar de ruta', async () => {
    setRol('ADMIN');
    const backend = makeSolicitudesBackend([
      makeSolicitud({ id: 1, nombre: 'Ana', apellido: 'Uno', usuario: { estadoRegistro: 'PENDIENTE' } }),
      makeSolicitud({ id: 2, nombre: 'Beto', apellido: 'Dos', usuario: { estadoRegistro: 'PENDIENTE' } }),
    ]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    renderAdminShell();

    // 1-3. Dos solicitudes pendientes → el badge indica 2.
    expect(await screen.findByLabelText('2 pendientes')).toHaveTextContent('2');

    // 4-5. Aprobar una → el badge pasa a 1.
    await clickFirst(await screen.findAllByRole('button', { name: /aprobar solicitud de ana uno/i }), user);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /aprobar/i }));
    expect(await screen.findByLabelText('1 pendientes')).toHaveTextContent('1');

    // 6-7. Rechazar la restante → el badge desaparece al llegar a 0.
    await clickFirst(await screen.findAllByRole('button', { name: /rechazar solicitud de beto dos/i }), user);
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByLabelText(/motivo del rechazo/i), 'No se pudo verificar la matrícula.');
    await user.click(dialog.getByRole('button', { name: /rechazar solicitud/i }));

    await waitFor(() => expect(screen.queryByLabelText(/pendientes/i)).not.toBeInTheDocument());
  });

  it('eliminar una solicitud RECHAZADA no decrementa el badge de pendientes', async () => {
    setRol('ADMIN');
    const backend = makeSolicitudesBackend([
      makeSolicitud({ id: 1, nombre: 'Ana', apellido: 'Uno', usuario: { estadoRegistro: 'PENDIENTE' } }),
      makeSolicitud({ id: 2, nombre: 'Beto', apellido: 'Dos', usuario: { estadoRegistro: 'PENDIENTE' } }),
      makeSolicitud({ id: 3, nombre: 'Rech', apellido: 'Azada', usuario: { estadoRegistro: 'RECHAZADO' } }),
    ]);
    server.use(...backend.handlers);
    const user = userEvent.setup();
    renderAdminShell();

    expect(await screen.findByLabelText('2 pendientes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rechazadas' }));
    await clickFirst(await screen.findAllByRole('button', { name: /eliminar solicitud de rech azada/i }), user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /eliminar definitivamente/i }),
    );

    expect(await screen.findByText(/solicitud eliminada/i)).toBeInTheDocument();
    // El badge de pendientes sigue en 2 (la eliminación tocó el filtro RECHAZADO).
    expect(screen.getByLabelText('2 pendientes')).toBeInTheDocument();
    expect(backend.hits.remove).toBe(1);
  });

  it('no muestra la sección ni el badge de solicitudes para un PRODUCTOR', () => {
    setRol('PRODUCTOR');
    useSolicitudesPendingStore.getState().setCount(5);

    render(
      <MemoryRouter initialEntries={['/intranet/dashboard']}>
        <AppSidebar />
      </MemoryRouter>,
    );

    expect(screen.queryByText('Solicitudes de registro')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/pendientes/i)).not.toBeInTheDocument();
  });

  it('representa 99+ cuando el contador supera 99', () => {
    const item: SidebarItem = {
      label: 'Solicitudes de registro',
      to: '/admin/solicitudes',
      icon: () => null,
      badgeKey: 'solicitudesPendientes',
    };

    render(
      <MemoryRouter>
        <SidebarLink item={item} badge={150} />
      </MemoryRouter>,
    );

    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('no renderiza badge cuando el contador es 0', () => {
    const item: SidebarItem = {
      label: 'Solicitudes de registro',
      to: '/admin/solicitudes',
      icon: () => null,
      badgeKey: 'solicitudesPendientes',
    };

    render(
      <MemoryRouter>
        <SidebarLink item={item} badge={0} />
      </MemoryRouter>,
    );

    expect(screen.queryByLabelText(/pendientes/i)).not.toBeInTheDocument();
  });
});
