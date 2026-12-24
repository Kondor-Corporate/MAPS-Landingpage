export type ChangeMyPasswordBody = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

/** Cuerpo del autorregistro público de un productor (POST /auth/register). */
export type RegisterProducerBody = {
  nombre: string;
  apellido: string;
  dni: string;
  email: string;
  telefono: string;
  localidad: string;
  direccion: string;
  matricula: string;
  password: string;
  confirmPassword: string;
  consentimiento: true;
  /** Honeypot anti-bot: debe permanecer vacío. */
  website?: string;
};
