import type { EstadoRegistro } from '@/modules/admin/types/adminProducer';

const ESTADO: Record<EstadoRegistro, { label: string; className: string }> = {
  PENDIENTE: { label: 'Pendiente', className: 'bg-amber-100 text-amber-800' },
  APROBADO: { label: 'Aprobada', className: 'bg-emerald-100 text-emerald-800' },
  RECHAZADO: { label: 'Rechazada', className: 'bg-rose-100 text-rose-800' },
};

export function SolicitudEstadoBadge({ estado }: { estado: EstadoRegistro }) {
  const { label, className } = ESTADO[estado];
  return (
    <span
      className={['inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', className].join(' ')}
    >
      {label}
    </span>
  );
}
