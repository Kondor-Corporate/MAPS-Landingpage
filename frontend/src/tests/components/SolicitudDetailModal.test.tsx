import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SolicitudDetailModal } from '@/modules/admin/components/SolicitudDetailModal';
import { formatDateLong } from '@/shared/utils/date';
import { makeSolicitud } from '@/tests/fixtures/adminProducer';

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
});

/** Lee el valor (`dd`) de una fila etiquetada por `label` dentro del diálogo. */
function rowValue(label: string): string {
  const dt = within(screen.getByRole('dialog')).getByText(label);
  return dt.parentElement?.querySelector('dd')?.textContent ?? '';
}

describe('SolicitudDetailModal', () => {
  it('no renderiza nada cuando no hay solicitud (cerrado)', () => {
    render(<SolicitudDetailModal solicitud={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renderiza datos personales y profesionales al abrirse', () => {
    const solicitud = makeSolicitud({
      nombre: 'Lucía',
      apellido: 'Fernández',
      dni: '28999111',
      telefono: '3415559900',
      ciudad: 'Santa Fe',
      direccion: 'Bv. Gálvez 1500',
      matricula: 'MP-7788',
      usuario: { usuario: 'lucia.fernandez@example.com' },
    });
    render(<SolicitudDetailModal solicitud={solicitud} onClose={vi.fn()} />);

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('heading', { name: 'Lucía Fernández' })).toBeInTheDocument();
    // Datos personales.
    expect(rowValue('Nombre')).toBe('Lucía');
    expect(rowValue('Apellido')).toBe('Fernández');
    expect(rowValue('DNI')).toBe('28999111');
    expect(rowValue('Email')).toBe('lucia.fernandez@example.com');
    expect(rowValue('Teléfono')).toBe('3415559900');
    expect(rowValue('Localidad')).toBe('Santa Fe');
    expect(rowValue('Dirección')).toBe('Bv. Gálvez 1500');
    // Datos profesionales.
    expect(rowValue('Matrícula')).toBe('MP-7788');
    expect(rowValue('Recibida')).toBe(formatDateLong(solicitud.createdAt));
  });

  it('muestra el estado de registro en el encabezado', () => {
    render(
      <SolicitudDetailModal
        solicitud={makeSolicitud({ usuario: { estadoRegistro: 'PENDIENTE' } })}
        onClose={vi.fn()}
      />,
    );
    expect(within(screen.getByRole('dialog')).getByText('Pendiente')).toBeInTheDocument();
  });

  it('muestra la fecha de revisión sólo cuando existe', () => {
    const sinRevisar = makeSolicitud({ usuario: { revisadoEn: null } });
    const { rerender } = render(<SolicitudDetailModal solicitud={sinRevisar} onClose={vi.fn()} />);
    expect(screen.queryByText('Revisada')).not.toBeInTheDocument();

    const revisada = makeSolicitud({
      usuario: { estadoRegistro: 'APROBADO', revisadoEn: '2026-06-20T12:00:00.000Z' },
    });
    rerender(<SolicitudDetailModal solicitud={revisada} onClose={vi.fn()} />);
    expect(rowValue('Revisada')).toBe(formatDateLong('2026-06-20T12:00:00.000Z'));
  });

  it('muestra el motivo de rechazo sólo para solicitudes RECHAZADAS con motivo', () => {
    const rechazada = makeSolicitud({
      usuario: { estadoRegistro: 'RECHAZADO', motivoRechazo: 'No se pudo verificar la matrícula.' },
    });
    const { rerender } = render(<SolicitudDetailModal solicitud={rechazada} onClose={vi.fn()} />);
    expect(screen.getByText('Motivo del rechazo')).toBeInTheDocument();
    expect(screen.getByText('No se pudo verificar la matrícula.')).toBeInTheDocument();

    const pendiente = makeSolicitud({ usuario: { estadoRegistro: 'PENDIENTE', motivoRechazo: null } });
    rerender(<SolicitudDetailModal solicitud={pendiente} onClose={vi.fn()} />);
    expect(screen.queryByText('Motivo del rechazo')).not.toBeInTheDocument();
  });

  it('muestra "—" en los campos opcionales ausentes', () => {
    const solicitud = makeSolicitud({ dni: null, telefono: null, direccion: null });
    render(<SolicitudDetailModal solicitud={solicitud} onClose={vi.fn()} />);
    expect(rowValue('DNI')).toBe('—');
    expect(rowValue('Teléfono')).toBe('—');
    expect(rowValue('Dirección')).toBe('—');
  });

  it('invoca onClose al pulsar el botón de cerrar', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<SolicitudDetailModal solicitud={makeSolicitud()} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: /cerrar modal/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
