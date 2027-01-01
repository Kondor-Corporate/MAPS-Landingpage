import { create } from 'zustand';
import { listSolicitudes } from '@/modules/admin/services/solicitudes.service';
import { getAuthState, useAuthStore } from '@/store/authStore';

/**
 * Fuente de verdad única del contador de solicitudes PENDIENTES que alimenta el
 * badge del sidebar (escritorio y móvil). Al compartir el estado vía Zustand, el
 * contador se mantiene sincronizado entre todos sus consumidores y puede refrescarse
 * tras una mutación admin (aprobar/rechazar) sin recargar la app ni cambiar de ruta.
 *
 * El servidor es la fuente de verdad: nunca se decrementa de forma optimista. Las
 * acciones del dashboard reescriben el contador con el total devuelto por el backend
 * (vía `setCount`), lo que evita decrementos incorrectos ante fallos o concurrencia.
 */
type SolicitudesPendingState = {
  /** Cantidad de solicitudes PENDIENTES conocida. */
  count: number;
  /** `true` una vez resuelta la primera consulta (o reset) para distinguir "aún sin cargar". */
  loaded: boolean;
  /** Consulta el total de pendientes al backend (sólo ADMIN/SUPERADMIN). */
  refresh: () => Promise<void>;
  /** Fija el contador con un total ya conocido (p. ej. tras refetch del listado). */
  setCount: (count: number) => void;
  /** Reinicia el contador (cierre de sesión o cambio de usuario). */
  reset: () => void;
};

/**
 * Secuencia monótona para descartar respuestas antiguas: toda escritura del contador
 * (refresh, setCount, reset) incrementa `seq`; una respuesta de `refresh` sólo se aplica
 * si su `seq` sigue siendo el más reciente. Así, respuestas lentas no sobrescriben un
 * estado más nuevo.
 */
let seq = 0;

function canManage(): boolean {
  const rol = getAuthState().user?.rol;
  return rol === 'ADMIN' || rol === 'SUPERADMIN';
}

export const useSolicitudesPendingStore = create<SolicitudesPendingState>((set) => ({
  count: 0,
  loaded: false,
  refresh: async () => {
    if (!canManage()) {
      seq += 1;
      set({ count: 0, loaded: true });
      return;
    }
    const mySeq = (seq += 1);
    try {
      const rows = await listSolicitudes({ estado: 'PENDIENTE' });
      if (mySeq !== seq) return; // respuesta antigua: una escritura más nueva ya ocurrió
      set({ count: rows.length, loaded: true });
    } catch {
      // Silencioso: el badge es informativo y no debe romper la navegación.
      if (mySeq !== seq) return;
    }
  },
  setCount: (count: number) => {
    seq += 1; // este total es el más reciente: descarta refreshes en vuelo
    set({ count, loaded: true });
  },
  reset: () => {
    seq += 1; // invalida respuestas en vuelo
    set({ count: 0, loaded: false });
  },
}));

/**
 * Limpia el contador al cerrar sesión o cambiar de usuario. Se suscribe una sola vez
 * (a nivel de módulo) a los cambios de identidad del `authStore`.
 */
let lastUserId: number | null = getAuthState().user?.id ?? null;
useAuthStore.subscribe((state) => {
  const id = state.user?.id ?? null;
  if (id !== lastUserId) {
    lastUserId = id;
    useSolicitudesPendingStore.getState().reset();
  }
});
