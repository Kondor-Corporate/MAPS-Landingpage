import { useMemo, useRef, useState } from 'react';
import { RejectSolicitudModal } from '@/modules/admin/components/RejectSolicitudModal';
import { SolicitudDetailModal } from '@/modules/admin/components/SolicitudDetailModal';
import { SolicitudesTable } from '@/modules/admin/components/SolicitudesTable';
import { useAdminSolicitudes } from '@/modules/admin/hooks/useAdminSolicitudes';
import { getApiErrorMessage } from '@/modules/admin/lib/apiError';
import type { AdminProducer, EstadoRegistro } from '@/modules/admin/types/adminProducer';
import { ConfirmDialog } from '@/shared/components/ConfirmDialog';
import { MapsFeedbackToastHost, useMapsFeedback } from '@/shared/components/MapsFeedbackToast';
import { TablePagination } from '@/shared/components/TablePagination';

const TABS: { estado: EstadoRegistro; label: string }[] = [
  { estado: 'PENDIENTE', label: 'Pendientes' },
  { estado: 'APROBADO', label: 'Aprobadas' },
  { estado: 'RECHAZADO', label: 'Rechazadas' },
];

const EMPTY_BY_ESTADO: Record<EstadoRegistro, string> = {
  PENDIENTE: 'No hay solicitudes pendientes.',
  APROBADO: 'No hay solicitudes aprobadas.',
  RECHAZADO: 'No hay solicitudes rechazadas.',
};

export function SolicitudesDashboard() {
  const [estado, setEstado] = useState<EstadoRegistro>('PENDIENTE');
  const { data, loading, error, refetch, approve, reject, remove } = useAdminSolicitudes(estado);
  const { toast, dismiss, showSuccess } = useMapsFeedback();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [detail, setDetail] = useState<AdminProducer | null>(null);
  const [toApprove, setToApprove] = useState<AdminProducer | null>(null);
  const [toReject, setToReject] = useState<AdminProducer | null>(null);
  const [toDelete, setToDelete] = useState<AdminProducer | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const actionLockRef = useRef(false);

  const hasSearch = search.trim() !== '';
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data;
    return data.filter((s) =>
      [s.nombre, s.apellido, s.dni ?? '', s.matricula ?? '', s.ciudad ?? '', s.usuario.usuario].some((field) =>
        field.toLowerCase().includes(term),
      ),
    );
  }, [data, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  function changeTab(next: EstadoRegistro) {
    setEstado(next);
    setPage(1);
    setSearch('');
  }

  async function handleApprove() {
    if (!toApprove || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      await approve(toApprove.id);
      setToApprove(null);
      showSuccess('Solicitud aprobada. La cuenta quedó habilitada.');
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'No se pudo aprobar la solicitud.'));
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  }

  async function handleReject(motivo: string) {
    if (!toReject) return;
    await reject(toReject.id, motivo);
    setToReject(null);
    showSuccess('Solicitud rechazada.');
  }

  async function handleDelete() {
    if (!toDelete || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      await remove(toDelete.id);
      setToDelete(null);
      showSuccess('Solicitud eliminada. La identidad quedó liberada.');
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'No se pudo eliminar la solicitud.'));
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 px-4 py-5 sm:px-8 sm:py-6">
      <MapsFeedbackToastHost toast={toast} onDismiss={dismiss} />
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold text-maps-heading">Solicitudes de registro</h1>
        <p className="text-sm text-maps-muted">
          Revisá, aprobá o rechazá las solicitudes de registro de productores.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-maps-border">
        {TABS.map((tab) => (
          <button
            key={tab.estado}
            type="button"
            onClick={() => changeTab(tab.estado)}
            className={[
              '-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition',
              estado === tab.estado
                ? 'border-maps-brand text-maps-brand'
                : 'border-transparent text-maps-muted hover:text-maps-heading',
            ].join(' ')}
            aria-current={estado === tab.estado ? 'page' : undefined}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
          <span>{error}</span>
          <button type="button" onClick={() => void refetch()} className="font-semibold underline">
            Reintentar
          </button>
        </div>
      ) : null}

      <div className="flex">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Buscar por nombre, DNI, email o matrícula"
          className="w-full max-w-sm rounded-lg border border-maps-border bg-white px-3 py-2 text-sm text-maps-heading transition focus:border-maps-brand focus:outline-none focus:ring-2 focus:ring-maps-brand/20"
        />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-maps-border bg-white px-6 py-10 text-center text-sm text-maps-muted">
          Cargando solicitudes…
        </div>
      ) : (
        <SolicitudesTable
          solicitudes={paginated}
          emptyMessage={hasSearch ? 'No encontramos solicitudes con esos criterios.' : EMPTY_BY_ESTADO[estado]}
          onView={setDetail}
          onApprove={estado === 'PENDIENTE' ? setToApprove : undefined}
          onReject={estado === 'PENDIENTE' ? setToReject : undefined}
          onDelete={estado === 'RECHAZADO' ? setToDelete : undefined}
        />
      )}

      {!loading && filtered.length > 0 ? (
        <TablePagination
          page={safePage}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}

      <SolicitudDetailModal solicitud={detail} onClose={() => setDetail(null)} />

      <ConfirmDialog
        isOpen={toApprove !== null}
        onClose={() => {
          if (!actionBusy) {
            setToApprove(null);
            setActionError(null);
          }
        }}
        onConfirm={handleApprove}
        title="¿Aprobar esta solicitud?"
        description={
          toApprove ? (
            <>
              Se habilitará la cuenta de{' '}
              <strong className="text-maps-heading">
                {toApprove.nombre} {toApprove.apellido}
              </strong>
              . Podrá iniciar sesión con la contraseña que definió al registrarse.
            </>
          ) : null
        }
        tone="success"
        busy={actionBusy}
        error={actionError}
        confirmLabel="Aprobar"
        confirmLoadingLabel="Aprobando…"
        ariaLabel="Confirmar aprobación de solicitud"
      />

      <RejectSolicitudModal
        solicitud={toReject}
        onClose={() => setToReject(null)}
        onConfirm={handleReject}
      />

      <ConfirmDialog
        isOpen={toDelete !== null}
        onClose={() => {
          if (!actionBusy) {
            setToDelete(null);
            setActionError(null);
          }
        }}
        onConfirm={handleDelete}
        title="¿Eliminar esta solicitud rechazada?"
        description={
          toDelete ? (
            <>
              Se eliminarán definitivamente los datos de{' '}
              <strong className="text-maps-heading">
                {toDelete.nombre} {toDelete.apellido}
              </strong>
              , liberando su email, DNI y matrícula para una nueva solicitud.
              <span className="mt-1 block">Esta acción no se puede deshacer.</span>
            </>
          ) : null
        }
        tone="danger"
        busy={actionBusy}
        error={actionError}
        confirmLabel="Eliminar definitivamente"
        confirmLoadingLabel="Eliminando…"
        ariaLabel="Confirmar eliminación de solicitud"
      />
    </div>
  );
}
