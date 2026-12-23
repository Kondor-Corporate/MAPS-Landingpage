import { useCallback, useEffect, useState } from 'react';
import { getApiErrorMessage } from '@/modules/admin/lib/apiError';
import {
  approveSolicitud,
  deleteSolicitud,
  listSolicitudes,
  rejectSolicitud,
} from '@/modules/admin/services/solicitudes.service';
import type { AdminProducer, EstadoRegistro } from '@/modules/admin/types/adminProducer';

/**
 * Carga de solicitudes de registro por estado y acciones de resolución
 * (aprobar/rechazar/eliminar). Tras cada acción refresca el listado para reflejar
 * el cambio de estado y que el filtro vigente deje de mostrar la fila resuelta.
 */
export function useAdminSolicitudes(estado: EstadoRegistro) {
  const [data, setData] = useState<AdminProducer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const rows = await listSolicitudes({ estado });
      setData(rows);
    } catch (err) {
      setError(getApiErrorMessage(err));
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [estado]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const approve = useCallback(
    async (id: number) => {
      await approveSolicitud(id);
      await refetch();
    },
    [refetch],
  );

  const reject = useCallback(
    async (id: number, motivo: string) => {
      await rejectSolicitud(id, motivo);
      await refetch();
    },
    [refetch],
  );

  const remove = useCallback(
    async (id: number) => {
      await deleteSolicitud(id);
      await refetch();
    },
    [refetch],
  );

  return { data, loading, error, refetch, approve, reject, remove };
}
