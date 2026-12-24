import { Check, Eye, Inbox, Trash2, X } from 'lucide-react';
import { SolicitudEstadoBadge } from '@/modules/admin/components/SolicitudEstadoBadge';
import type { AdminProducer } from '@/modules/admin/types/adminProducer';
import { formatDateShort } from '@/shared/utils/date';

type Props = {
  solicitudes: AdminProducer[];
  emptyMessage: string;
  onView: (s: AdminProducer) => void;
  onApprove?: (s: AdminProducer) => void;
  onReject?: (s: AdminProducer) => void;
  onDelete?: (s: AdminProducer) => void;
};

const COLUMNS = ['Nombre', 'DNI', 'Email', 'Teléfono', 'Matrícula', 'Localidad', 'Estado', 'Recibida', 'Acciones'];

function Actions({
  solicitud,
  onView,
  onApprove,
  onReject,
  onDelete,
}: {
  solicitud: AdminProducer;
  onView: (s: AdminProducer) => void;
  onApprove?: (s: AdminProducer) => void;
  onReject?: (s: AdminProducer) => void;
  onDelete?: (s: AdminProducer) => void;
}) {
  const pending = solicitud.usuario.estadoRegistro === 'PENDIENTE';
  const rejected = solicitud.usuario.estadoRegistro === 'RECHAZADO';
  return (
    <div className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={() => onView(solicitud)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-maps-body transition hover:bg-maps-surface"
        aria-label={`Ver solicitud de ${solicitud.nombre} ${solicitud.apellido}`}
        title="Ver detalle"
      >
        <Eye size={16} strokeWidth={1.75} aria-hidden />
        Ver
      </button>
      {pending && onApprove ? (
        <button
          type="button"
          onClick={() => onApprove(solicitud)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
          aria-label={`Aprobar solicitud de ${solicitud.nombre} ${solicitud.apellido}`}
          title="Aprobar"
        >
          <Check size={16} strokeWidth={1.75} aria-hidden />
          Aprobar
        </button>
      ) : null}
      {pending && onReject ? (
        <button
          type="button"
          onClick={() => onReject(solicitud)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
          aria-label={`Rechazar solicitud de ${solicitud.nombre} ${solicitud.apellido}`}
          title="Rechazar"
        >
          <X size={16} strokeWidth={1.75} aria-hidden />
          Rechazar
        </button>
      ) : null}
      {rejected && onDelete ? (
        <button
          type="button"
          onClick={() => onDelete(solicitud)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
          aria-label={`Eliminar solicitud de ${solicitud.nombre} ${solicitud.apellido}`}
          title="Eliminar definitivamente"
        >
          <Trash2 size={16} strokeWidth={1.75} aria-hidden />
          Eliminar
        </button>
      ) : null}
    </div>
  );
}

export function SolicitudesTable({ solicitudes, emptyMessage, onView, onApprove, onReject, onDelete }: Props) {
  if (solicitudes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-maps-border bg-white px-6 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-maps-brand-soft text-maps-brand">
          <Inbox size={22} strokeWidth={1.75} />
        </span>
        <p className="text-sm font-medium text-maps-heading">Sin resultados</p>
        <p className="text-xs text-maps-muted">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-maps-border bg-white shadow-card">
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-full">
          <thead className="bg-maps-surface">
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col}
                  scope="col"
                  className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-maps-muted"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {solicitudes.map((s, idx) => (
              <tr
                key={s.id}
                className={['transition hover:bg-maps-surface/60', idx > 0 ? 'border-t border-maps-border' : ''].join(' ')}
              >
                <td className="whitespace-nowrap px-5 py-3.5 text-sm font-semibold text-maps-heading">
                  {s.nombre} {s.apellido}
                </td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-maps-muted">{s.dni ?? '—'}</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-maps-muted">{s.usuario.usuario}</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-maps-muted">{s.telefono ?? '—'}</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-maps-muted">{s.matricula ?? '—'}</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-maps-muted">{s.ciudad ?? '—'}</td>
                <td className="whitespace-nowrap px-5 py-3.5">
                  <SolicitudEstadoBadge estado={s.usuario.estadoRegistro} />
                </td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-maps-muted">
                  {formatDateShort(s.createdAt)}
                </td>
                <td className="whitespace-nowrap px-5 py-3.5">
                  <Actions
                    solicitud={s}
                    onView={onView}
                    onApprove={onApprove}
                    onReject={onReject}
                    onDelete={onDelete}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col divide-y divide-maps-border md:hidden">
        {solicitudes.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 p-4">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-maps-heading">
                {s.nombre} {s.apellido}
              </span>
              <SolicitudEstadoBadge estado={s.usuario.estadoRegistro} />
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-maps-muted">
              <div>
                <dt className="font-semibold text-maps-body">DNI</dt>
                <dd>{s.dni ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-maps-body">Email</dt>
                <dd className="truncate">{s.usuario.usuario}</dd>
              </div>
              <div>
                <dt className="font-semibold text-maps-body">Matrícula</dt>
                <dd>{s.matricula ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-maps-body">Localidad</dt>
                <dd>{s.ciudad ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-maps-body">Recibida</dt>
                <dd>{formatDateShort(s.createdAt)}</dd>
              </div>
            </dl>
            <Actions
              solicitud={s}
              onView={onView}
              onApprove={onApprove}
              onReject={onReject}
              onDelete={onDelete}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
