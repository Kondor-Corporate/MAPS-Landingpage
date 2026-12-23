import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { listSolicitudes } from '@/modules/admin/services/solicitudes.service';
import { useAuthStore } from '@/store/authStore';

/**
 * Contador de solicitudes PENDIENTES para el badge de navegación. Sólo consulta
 * para ADMIN/SUPERADMIN. Se refresca al cambiar de ruta, de modo que resolver una
 * solicitud y navegar actualice el contador sin recargar la app.
 */
export function useSolicitudesPendingCount(): number {
  const rol = useAuthStore((s) => s.user?.rol);
  const canManage = rol === 'ADMIN' || rol === 'SUPERADMIN';
  const location = useLocation();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!canManage) {
      setCount(0);
      return;
    }
    try {
      const rows = await listSolicitudes({ estado: 'PENDIENTE' });
      setCount(rows.length);
    } catch {
      // Silencioso: el badge es informativo, no debe romper la navegación.
    }
  }, [canManage]);

  useEffect(() => {
    void refresh();
  }, [refresh, location.pathname]);

  return canManage ? count : 0;
}
