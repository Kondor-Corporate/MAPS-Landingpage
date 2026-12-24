import { http, HttpResponse, type RequestHandler } from 'msw';
import type { AdminProducer, EstadoRegistro } from '@/modules/admin/types/adminProducer';
import { API_BASE } from '@/tests/mocks/server';

function ok<T>(data: T) {
  return HttpResponse.json({ data, message: 'OK', error: null });
}

/**
 * Backend en memoria de solicitudes para MSW. Modela la frontera HTTP real:
 * - GET `/producers/solicitudes?estado` filtra por estado.
 * - POST `/:id/aprobar` y `/:id/rechazar` mutan `estadoRegistro` (idempotencia no modelada).
 * - DELETE `/:id/solicitud` elimina la fila.
 *
 * Permite escribir tests de flujo sin mockear implementaciones internas. `getRows`
 * expone el estado actual y `hits` cuenta las llamadas a cada endpoint.
 */
export function makeSolicitudesBackend(initial: AdminProducer[]) {
  let rows: AdminProducer[] = initial.map((r) => ({ ...r, usuario: { ...r.usuario } }));
  const hits = { list: 0, approve: 0, reject: 0, remove: 0 };

  function setEstado(id: number, estado: EstadoRegistro, motivo: string | null = null) {
    rows = rows.map((r) =>
      r.id === id
        ? { ...r, usuario: { ...r.usuario, estadoRegistro: estado, motivoRechazo: motivo } }
        : r,
    );
    return rows.find((r) => r.id === id) ?? null;
  }

  const handlers: RequestHandler[] = [
    http.get(`${API_BASE}/producers/solicitudes`, ({ request }) => {
      hits.list += 1;
      const estado = new URL(request.url).searchParams.get('estado') as EstadoRegistro | null;
      const data = estado ? rows.filter((r) => r.usuario.estadoRegistro === estado) : rows;
      return ok(data);
    }),
    http.post(`${API_BASE}/producers/:id/aprobar`, ({ params }) => {
      hits.approve += 1;
      return ok(setEstado(Number(params.id), 'APROBADO'));
    }),
    http.post(`${API_BASE}/producers/:id/rechazar`, async ({ params, request }) => {
      hits.reject += 1;
      const body = (await request.json()) as { motivo?: string };
      return ok(setEstado(Number(params.id), 'RECHAZADO', body.motivo ?? null));
    }),
    http.delete(`${API_BASE}/producers/:id/solicitud`, ({ params }) => {
      hits.remove += 1;
      rows = rows.filter((r) => r.id !== Number(params.id));
      return ok(null);
    }),
  ];

  return { handlers, hits, getRows: () => rows };
}
