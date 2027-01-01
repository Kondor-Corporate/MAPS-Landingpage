import { Modal } from '@/shared/components/Modal';
import { SolicitudEstadoBadge } from '@/modules/admin/components/SolicitudEstadoBadge';
import type { AdminProducer } from '@/modules/admin/types/adminProducer';
import { formatDateLong } from '@/shared/utils/date';

type Props = {
  solicitud: AdminProducer | null;
  onClose: () => void;
};

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-semibold uppercase tracking-wider text-maps-muted">{label}</dt>
      <dd className="text-sm text-maps-heading">{value?.trim() ? value : '—'}</dd>
    </div>
  );
}

export function SolicitudDetailModal({ solicitud, onClose }: Props) {
  const isOpen = solicitud !== null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-lg" ariaLabel="Detalle de solicitud de registro">
      {solicitud ? (
        <div className="flex flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-maps-border px-6 py-5 pr-12">
            <div>
              <h2 className="text-lg font-bold text-maps-heading">
                {solicitud.nombre} {solicitud.apellido}
              </h2>
              <p className="text-sm text-maps-muted">Solicitud de registro</p>
            </div>
            <SolicitudEstadoBadge estado={solicitud.usuario.estadoRegistro} />
          </header>

          <div className="flex flex-col gap-5 px-6 py-5">
            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-maps-brand">Datos personales</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Row label="Nombre" value={solicitud.nombre} />
                <Row label="Apellido" value={solicitud.apellido} />
                <Row label="DNI" value={solicitud.dni} />
                <Row label="Email" value={solicitud.usuario.usuario} />
                <Row label="Teléfono" value={solicitud.telefono} />
                <Row label="Localidad" value={solicitud.ciudad} />
                <Row label="Dirección" value={solicitud.direccion} />
              </dl>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-maps-brand">Datos profesionales</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Row label="Matrícula" value={solicitud.matricula} />
                <Row label="Recibida" value={formatDateLong(solicitud.createdAt)} />
                {solicitud.usuario.revisadoEn ? (
                  <Row label="Revisada" value={formatDateLong(solicitud.usuario.revisadoEn)} />
                ) : null}
              </dl>
            </section>

            {solicitud.usuario.estadoRegistro === 'RECHAZADO' && solicitud.usuario.motivoRechazo ? (
              <section className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700">Motivo del rechazo</h3>
                <p className="mt-1 text-sm text-rose-900">{solicitud.usuario.motivoRechazo}</p>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
