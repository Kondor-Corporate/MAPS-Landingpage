import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSolicitudesPendingStore } from '@/modules/admin/store/solicitudesPendingStore';
import { useAuthStore } from '@/store/authStore';

/**
 * Lee el contador de solicitudes PENDIENTES para el badge de navegación desde el
 * store compartido ([[solicitudesPendingStore]]). Sólo ADMIN/SUPERADMIN consultan.
 *
 * Se refresca al montar y al cambiar de ruta, de modo que navegar detecte nuevas
 * solicitudes creadas por otros usuarios. La sincronización inmediata tras aprobar o
 * rechazar la provee el propio store (reescrito por `useAdminSolicitudes`), por lo que
 * ya no hace falta cambiar de sección para actualizarlo.
 */
export function useSolicitudesPendingCount(): number {
  const rol = useAuthStore((s) => s.user?.rol);
  const canManage = rol === 'ADMIN' || rol === 'SUPERADMIN';
  const location = useLocation();
  const count = useSolicitudesPendingStore((s) => s.count);
  const refresh = useSolicitudesPendingStore((s) => s.refresh);

  useEffect(() => {
    void refresh();
  }, [refresh, canManage, location.pathname]);

  return canManage ? count : 0;
}
