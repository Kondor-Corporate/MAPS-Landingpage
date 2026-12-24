import type { AxiosResponse } from 'axios';
import { api } from '@/lib/axios';
import type { AdminProducer, EstadoRegistro } from '@/modules/admin/types/adminProducer';

type ApiSuccess<T> = { data: T; message: string; error: null };

function unwrap<T>(res: AxiosResponse<ApiSuccess<T>>): T {
  return res.data.data;
}

export type ListSolicitudesParams = {
  estado?: EstadoRegistro;
  search?: string;
};

/** Lista solicitudes de registro (productores) por estado y búsqueda. */
export async function listSolicitudes(params?: ListSolicitudesParams): Promise<AdminProducer[]> {
  const query: Record<string, string> = {};
  if (params?.estado) query.estado = params.estado;
  if (params?.search?.trim()) query.search = params.search.trim();
  const res = await api.get<ApiSuccess<AdminProducer[]>>('/producers/solicitudes', {
    params: Object.keys(query).length > 0 ? query : undefined,
  });
  return unwrap(res);
}

/** Aprueba una solicitud pendiente (habilita la cuenta). */
export async function approveSolicitud(id: number): Promise<AdminProducer> {
  const res = await api.post<ApiSuccess<AdminProducer>>(`/producers/${id}/aprobar`);
  return unwrap(res);
}

/** Rechaza una solicitud pendiente con un motivo obligatorio. */
export async function rejectSolicitud(id: number, motivo: string): Promise<AdminProducer> {
  const res = await api.post<ApiSuccess<AdminProducer>>(`/producers/${id}/rechazar`, { motivo });
  return unwrap(res);
}

/** Elimina definitivamente una solicitud rechazada (libera email/DNI/matrícula). */
export async function deleteSolicitud(id: number): Promise<void> {
  await api.delete<ApiSuccess<null>>(`/producers/${id}/solicitud`);
}
