import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RejectSolicitudModal } from '@/modules/admin/components/RejectSolicitudModal';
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const SOLICITUD = makeSolicitud({ nombre: 'Lucía', apellido: 'Fernández' });

function getMotivo() {
  return screen.getByLabelText(/motivo del rechazo/i);
}

function getSubmit() {
  return screen.getByRole('button', { name: /rechazar solicitud/i });
}

describe('RejectSolicitudModal', () => {
  it('permanece cerrado cuando no hay solicitud', () => {
    render(<RejectSolicitudModal solicitud={null} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('se abre con la solicitud y muestra el nombre del productor', () => {
    render(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Lucía Fernández')).toBeInTheDocument();
  });

  it('valida el motivo mínimo y no invoca onConfirm', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={onConfirm} />);

    await user.type(getMotivo(), 'ab');
    await user.click(getSubmit());

    expect(screen.getByText(/mínimo 3 caracteres/i)).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('respeta el máximo de caracteres del textarea', () => {
    render(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(getMotivo()).toHaveAttribute('maxlength', '500');
  });

  it('recorta espacios y confirma con el motivo normalizado', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={onConfirm} />);

    await user.type(getMotivo(), '   Matrícula no verificable   ');
    await user.click(getSubmit());

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Matrícula no verificable'));
  });

  it('muestra estado de carga y previene envíos múltiples', async () => {
    const user = userEvent.setup();
    const pending = deferred<void>();
    const onConfirm = vi.fn().mockReturnValue(pending.promise);
    render(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={onConfirm} />);

    await user.type(getMotivo(), 'Motivo válido');
    await user.click(getSubmit());

    expect(screen.getByRole('button', { name: /rechazando/i })).toBeDisabled();
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Reenviar el formulario mientras hay una operación en curso no dispara otra llamada.
    const form = getMotivo().closest('form');
    fireEvent.submit(form!);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    pending.resolve();
  });

  it('no permite cerrar mientras hay una operación en curso', async () => {
    const user = userEvent.setup();
    const pending = deferred<void>();
    const onClose = vi.fn();
    render(
      <RejectSolicitudModal
        solicitud={SOLICITUD}
        onClose={onClose}
        onConfirm={() => pending.promise}
      />,
    );

    await user.type(getMotivo(), 'Motivo válido');
    await user.click(getSubmit());

    await user.click(screen.getByRole('button', { name: /cerrar modal/i }));
    expect(onClose).not.toHaveBeenCalled();

    pending.resolve();
  });

  it('muestra el error cuando onConfirm rechaza', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValue(new Error('No se pudo rechazar la solicitud.'));
    render(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={onConfirm} />);

    await user.type(getMotivo(), 'Motivo válido');
    await user.click(getSubmit());

    expect(await screen.findByRole('alert')).toHaveTextContent(/no se pudo rechazar la solicitud/i);
  });

  it('reinicia el formulario al volver a abrir el modal', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={vi.fn()} />,
    );

    await user.type(getMotivo(), 'Texto previo');
    expect(getMotivo()).toHaveValue('Texto previo');

    rerender(<RejectSolicitudModal solicitud={null} onClose={vi.fn()} onConfirm={vi.fn()} />);
    rerender(<RejectSolicitudModal solicitud={SOLICITUD} onClose={vi.fn()} onConfirm={vi.fn()} />);

    expect(getMotivo()).toHaveValue('');
  });
});
