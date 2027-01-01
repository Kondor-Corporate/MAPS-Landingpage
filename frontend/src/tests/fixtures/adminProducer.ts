import type { AdminProducer, EstadoRegistro } from '@/modules/admin/types/adminProducer';

let seq = 0;

type SolicitudOverrides = Partial<Omit<AdminProducer, 'usuario'>> & {
  usuario?: Partial<AdminProducer['usuario']>;
};

/**
 * Factory tipada de una solicitud de registro (AdminProducer) para tests. Devuelve un
 * registro PENDIENTE coherente por defecto; los overrides se mezclan en profundidad
 * sobre `usuario`. Cada llamada usa un `id` incremental salvo que se indique otro.
 */
export function makeSolicitud(overrides: SolicitudOverrides = {}): AdminProducer {
  seq += 1;
  const id = overrides.id ?? seq;
  const { usuario: usuarioOverrides, ...rest } = overrides;

  return {
    id,
    slug: `productor-${id}`,
    nombre: 'Ana',
    apellido: 'Gómez',
    bio: null,
    ciudad: 'Rosario',
    direccion: 'Av. Siempre Viva 123',
    dni: `3011122${id}`,
    foto: null,
    latitud: null,
    longitud: null,
    telefono: '3415551234',
    matricula: `MAT-${id}`,
    verificado: false,
    tituloProfesional: null,
    idiomas: [],
    whatsapp: null,
    anosExperiencia: null,
    clientesActivos: null,
    especialidades: [],
    redesSociales: [],
    certificaciones: [],
    createdAt: '2026-06-15T10:00:00.000Z',
    updatedAt: '2026-06-15T10:00:00.000Z',
    ...rest,
    usuario: {
      id,
      usuario: `ana.gomez${id}@example.com`,
      activo: false,
      rol: 'PRODUCTOR',
      createdAt: '2026-06-15T10:00:00.000Z',
      updatedAt: '2026-06-15T10:00:00.000Z',
      lastLoginAt: null,
      estadoRegistro: 'PENDIENTE' as EstadoRegistro,
      revisadoEn: null,
      revisadoPorId: null,
      motivoRechazo: null,
      ...usuarioOverrides,
    },
  };
}
