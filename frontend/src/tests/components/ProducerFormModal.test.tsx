import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProducerFormModal } from '@/modules/admin/components/ProducerFormModal';
import type { Producer } from '@/modules/admin/types/producer';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
});

type PickedLocation = {
  direccion: string;
  latitud?: number;
  longitud?: number;
  source: 'cleared' | 'geocoded' | 'manual';
};

vi.mock('@/shared/components/map/AddressMapPicker', () => ({
  AddressMapPicker: ({
    direccion,
    initialCoords,
    onChange,
  }: {
    direccion: string;
    initialCoords?: { latitud: number; longitud: number } | null;
    onChange: (location: PickedLocation) => void;
  }) => (
    <div>
      <span data-testid="picker-address">{direccion}</span>
      <span data-testid="picker-latitude">{initialCoords?.latitud ?? ''}</span>
      <span data-testid="picker-longitude">{initialCoords?.longitud ?? ''}</span>
      <button
        type="button"
        onClick={() =>
          onChange({
            direccion: 'Calle 50 1000, La Plata, Buenos Aires, Argentina',
            latitud: -34.9214,
            longitud: -57.9545,
            source: 'manual',
          })
        }
      >
        Simular ubicación confirmada
      </button>
    </div>
  ),
}));

const BASE_PRODUCER: Producer = {
  id: '1',
  slug: 'juan-perez',
  nombre: 'Juan',
  apellido: 'Pérez',
  avatarUrl: null,
  estado: 'ACTIVO',
  dni: null,
  email: 'juan.perez@example.com',
  telefono: null,
  sucursal: '',
  fechaAlta: '2026-01-01T00:00:00.000Z',
  ultimaActividad: '2026-01-01T00:00:00.000Z',
  ultimoLogin: null,
  matricula: null,
  verificado: false,
  tituloProfesional: null,
  anosExperiencia: null,
  clientesActivos: null,
  bio: null,
  ciudad: null,
  direccion: null,
  whatsapp: null,
  latitud: null,
  longitud: null,
  idiomas: [],
  especialidades: [],
  redesSociales: [],
  certificaciones: [],
};

function renderModal(props: Partial<React.ComponentProps<typeof ProducerFormModal>> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(
    <ProducerFormModal isOpen onClose={onClose} producer={BASE_PRODUCER} onSubmit={onSubmit} {...props} />,
  );
  return { onSubmit, onClose };
}

describe('ProducerFormModal (edición)', () => {
  it('no renderiza campos de contraseña (el alta manual fue retirada)', () => {
    renderModal();

    expect(screen.queryByLabelText(/contraseña/i)).not.toBeInTheDocument();
    expect(screen.getByText(/editar productor/i)).toBeInTheDocument();
  });

  it('el payload no incluye password', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderModal();

    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ password: expect.anything() }),
    );
  });

  it('inicializa el picker con dirección y coordenadas guardadas', () => {
    renderModal({
      producer: {
        ...BASE_PRODUCER,
        direccion: 'Calle 12 345, La Plata',
        latitud: -34.9123,
        longitud: -57.9456,
      },
    });

    expect(screen.getByTestId('picker-address')).toHaveTextContent('Calle 12 345, La Plata');
    expect(screen.getByTestId('picker-latitude')).toHaveTextContent('-34.9123');
    expect(screen.getByTestId('picker-longitude')).toHaveTextContent('-57.9456');
  });

  it('el payload incluye ambas coordenadas manuales', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderModal();

    await user.click(screen.getByRole('button', { name: /simular ubicación confirmada/i }));
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        direccion: 'Calle 50 1000, La Plata, Buenos Aires, Argentina',
        latitud: -34.9214,
        longitud: -57.9545,
      }),
    );
  });

  it('al reabrir usa las coordenadas guardadas más recientes', () => {
    const initialProducer = {
      ...BASE_PRODUCER,
      direccion: 'Calle 12 345, La Plata',
      latitud: -34.9123,
      longitud: -57.9456,
    };
    const { rerender } = render(
      <ProducerFormModal isOpen onClose={vi.fn()} producer={initialProducer} onSubmit={vi.fn()} />,
    );

    rerender(
      <ProducerFormModal isOpen={false} onClose={vi.fn()} producer={initialProducer} onSubmit={vi.fn()} />,
    );
    rerender(
      <ProducerFormModal
        isOpen
        onClose={vi.fn()}
        producer={{
          ...initialProducer,
          direccion: 'Calle 50 1000, La Plata',
          latitud: -35.1234,
          longitud: -58.5678,
        }}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByTestId('picker-address')).toHaveTextContent('Calle 50 1000, La Plata');
    expect(screen.getByTestId('picker-latitude')).toHaveTextContent('-35.1234');
    expect(screen.getByTestId('picker-longitude')).toHaveTextContent('-58.5678');
  });
});
