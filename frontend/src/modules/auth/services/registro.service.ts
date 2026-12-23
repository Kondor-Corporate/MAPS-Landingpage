import { api } from '@/lib/axios';
import type { RegisterProducerBody } from '@/modules/auth/types';

type ApiSuccess<T> = { data: T; message: string; error: null };

/**
 * Envía el autorregistro público de un productor. Resuelve cuando el servidor
 * confirma la recepción (201). No inicia sesión ni devuelve tokens: la cuenta
 * queda pendiente de aprobación.
 */
export async function registerProducer(body: RegisterProducerBody): Promise<void> {
  await api.post<ApiSuccess<null>>('/auth/register', body);
}
