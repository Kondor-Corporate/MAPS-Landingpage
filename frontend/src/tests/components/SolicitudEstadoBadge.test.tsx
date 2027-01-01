import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SolicitudEstadoBadge } from '@/modules/admin/components/SolicitudEstadoBadge';

describe('SolicitudEstadoBadge', () => {
  it('representa PENDIENTE con la etiqueta "Pendiente"', () => {
    render(<SolicitudEstadoBadge estado="PENDIENTE" />);
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('representa APROBADO con la etiqueta "Aprobada"', () => {
    render(<SolicitudEstadoBadge estado="APROBADO" />);
    expect(screen.getByText('Aprobada')).toBeInTheDocument();
  });

  it('representa RECHAZADO con la etiqueta "Rechazada"', () => {
    render(<SolicitudEstadoBadge estado="RECHAZADO" />);
    expect(screen.getByText('Rechazada')).toBeInTheDocument();
  });
});
