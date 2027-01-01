import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SolicitudesTable } from '@/modules/admin/components/SolicitudesTable';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';

function renderTable(props: Partial<Parameters<typeof SolicitudesTable>[0]> = {}) {
  const onView = vi.fn();
  const onApprove = vi.fn();
  const onReject = vi.fn();
  const onDelete = vi.fn();
  render(
    <SolicitudesTable
      solicitudes={props.solicitudes ?? [makeSolicitud()]}
      emptyMessage={props.emptyMessage ?? 'No hay solicitudes pendientes.'}
      onView={props.onView ?? onView}
      onApprove={'onApprove' in props ? props.onApprove : onApprove}
      onReject={'onReject' in props ? props.onReject : onReject}
      onDelete={'onDelete' in props ? props.onDelete : onDelete}
    />,
  );
  return { onView, onApprove, onReject, onDelete };
}

/** El componente renderiza una tabla (escritorio) y una lista (móvil). */
function desktopTable() {
  return screen.getByRole('table');
}

describe('SolicitudesTable', () => {
  it('muestra los datos del productor en la tabla de escritorio', () => {
    const solicitud = makeSolicitud({
      nombre: 'Lucía',
      apellido: 'Fernández',
      dni: '28999111',
      telefono: '3415559900',
      matricula: 'MP-7788',
      ciudad: 'Santa Fe',
      usuario: { usuario: 'lucia.fernandez@example.com' },
    });
    renderTable({ solicitudes: [solicitud] });

    const table = within(desktopTable());
    expect(table.getByText('Lucía Fernández')).toBeInTheDocument();
    expect(table.getByText('28999111')).toBeInTheDocument();
    expect(table.getByText('lucia.fernandez@example.com')).toBeInTheDocument();
    expect(table.getByText('3415559900')).toBeInTheDocument();
    expect(table.getByText('MP-7788')).toBeInTheDocument();
    expect(table.getByText('Santa Fe')).toBeInTheDocument();
  });

  it('renderiza las columnas de escritorio esperadas', () => {
    renderTable();
    const table = within(desktopTable());
    for (const col of ['Nombre', 'DNI', 'Email', 'Teléfono', 'Matrícula', 'Localidad', 'Estado', 'Recibida', 'Acciones']) {
      expect(table.getByRole('columnheader', { name: col })).toBeInTheDocument();
    }
  });

  it('presenta también la variante móvil con los mismos datos', () => {
    const solicitud = makeSolicitud({ nombre: 'Lucía', apellido: 'Fernández' });
    renderTable({ solicitudes: [solicitud] });
    // Nombre aparece en escritorio (tabla) y en móvil (lista) → dos veces.
    expect(screen.getAllByText('Lucía Fernández')).toHaveLength(2);
  });

  it('muestra el estado vacío con el mensaje recibido y sin tabla', () => {
    renderTable({ solicitudes: [], emptyMessage: 'No hay solicitudes rechazadas.' });
    expect(screen.getByText('Sin resultados')).toBeInTheDocument();
    expect(screen.getByText('No hay solicitudes rechazadas.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('muestra el badge de estado de cada solicitud', () => {
    renderTable({ solicitudes: [makeSolicitud({ usuario: { estadoRegistro: 'PENDIENTE' } })] });
    // Escritorio + móvil.
    expect(screen.getAllByText('Pendiente').length).toBeGreaterThanOrEqual(1);
  });

  it('ejecuta onView con la solicitud al pulsar "Ver"', async () => {
    const user = userEvent.setup();
    const solicitud = makeSolicitud({ nombre: 'Lucía', apellido: 'Fernández' });
    const { onView } = renderTable({ solicitudes: [solicitud] });

    const [verDesktop] = screen.getAllByRole('button', { name: /ver solicitud de lucía fernández/i });
    await user.click(verDesktop);

    expect(onView).toHaveBeenCalledWith(solicitud);
  });

  describe('acciones disponibles según estado', () => {
    it('PENDIENTE expone Ver, Aprobar y Rechazar', () => {
      renderTable({ solicitudes: [makeSolicitud({ usuario: { estadoRegistro: 'PENDIENTE' } })] });
      // Cada acción se renderiza en escritorio y móvil.
      expect(screen.getAllByRole('button', { name: /ver solicitud de/i })).toHaveLength(2);
      expect(screen.getAllByRole('button', { name: /aprobar solicitud de/i })).toHaveLength(2);
      expect(screen.getAllByRole('button', { name: /rechazar solicitud de/i })).toHaveLength(2);
      expect(screen.queryByRole('button', { name: /eliminar solicitud de/i })).not.toBeInTheDocument();
    });

    it('APROBADO expone sólo Ver', () => {
      renderTable({ solicitudes: [makeSolicitud({ usuario: { estadoRegistro: 'APROBADO' } })] });
      expect(screen.getAllByRole('button', { name: /ver solicitud de/i })).toHaveLength(2);
      expect(screen.queryByRole('button', { name: /aprobar solicitud de/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /rechazar solicitud de/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /eliminar solicitud de/i })).not.toBeInTheDocument();
    });

    it('RECHAZADO expone Ver y Eliminar cuando se provee onDelete', () => {
      renderTable({ solicitudes: [makeSolicitud({ usuario: { estadoRegistro: 'RECHAZADO' } })] });
      expect(screen.getAllByRole('button', { name: /ver solicitud de/i })).toHaveLength(2);
      expect(screen.getAllByRole('button', { name: /eliminar solicitud de/i })).toHaveLength(2);
      expect(screen.queryByRole('button', { name: /aprobar solicitud de/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /rechazar solicitud de/i })).not.toBeInTheDocument();
    });

    it('RECHAZADO sin onDelete no muestra Eliminar', () => {
      renderTable({
        solicitudes: [makeSolicitud({ usuario: { estadoRegistro: 'RECHAZADO' } })],
        onDelete: undefined,
      });
      expect(screen.queryByRole('button', { name: /eliminar solicitud de/i })).not.toBeInTheDocument();
    });
  });
});
