import { isAxiosError } from 'axios';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage } from '@/modules/admin/lib/apiError';
import { registerProducer } from '@/modules/auth/services/registro.service';
import type { RegisterProducerBody } from '@/modules/auth/types';
import { AuthLayout } from '@/shared/layouts/AuthLayout';
import { MAPS_WHATSAPP_NUMBER, getWhatsappLink } from '@/shared/lib/producerContact';

type FormState = {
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
  consentimiento: boolean;
  /** Honeypot anti-bot: oculto; debe permanecer vacío. */
  website: string;
};

type FieldErrors = Partial<Record<keyof FormState, string>>;

const EMPTY_FORM: FormState = {
  nombre: '',
  apellido: '',
  dni: '',
  email: '',
  telefono: '',
  localidad: '',
  direccion: '',
  matricula: '',
  password: '',
  confirmPassword: '',
  consentimiento: false,
  website: '',
};

/** Validación en cliente alineada con el schema Zod del backend (registro.schema.ts). */
function validate(form: FormState): FieldErrors {
  const errors: FieldErrors = {};

  const nombre = form.nombre.trim();
  if (!nombre) errors.nombre = 'Ingresá tu nombre';
  else if (nombre.length > 80) errors.nombre = 'Máximo 80 caracteres';

  const apellido = form.apellido.trim();
  if (!apellido) errors.apellido = 'Ingresá tu apellido';
  else if (apellido.length > 80) errors.apellido = 'Máximo 80 caracteres';

  const dni = form.dni.replace(/[.\s]/g, '');
  if (!dni) errors.dni = 'Ingresá tu DNI';
  else if (!/^\d{7,9}$/.test(dni)) errors.dni = 'DNI inválido (7 a 9 dígitos)';

  const email = form.email.trim();
  if (!email) errors.email = 'Ingresá tu correo electrónico';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Email inválido';
  else if (email.length > 180) errors.email = 'Máximo 180 caracteres';

  const telefono = form.telefono.trim();
  if (!telefono) errors.telefono = 'Ingresá tu teléfono';
  else if (telefono.length < 6) errors.telefono = 'Teléfono inválido';
  else if (telefono.length > 30) errors.telefono = 'Máximo 30 caracteres';
  else if (!/^[\d\s()+-]+$/.test(telefono)) errors.telefono = 'Teléfono inválido';

  const localidad = form.localidad.trim();
  if (!localidad) errors.localidad = 'Ingresá tu localidad';
  else if (localidad.length < 2) errors.localidad = 'Mínimo 2 caracteres';
  else if (localidad.length > 120) errors.localidad = 'Máximo 120 caracteres';

  const direccion = form.direccion.trim();
  if (!direccion) errors.direccion = 'Ingresá tu dirección';
  else if (direccion.length < 5) errors.direccion = 'Mínimo 5 caracteres';
  else if (direccion.length > 180) errors.direccion = 'Máximo 180 caracteres';

  const matricula = form.matricula.trim();
  if (!matricula) errors.matricula = 'Ingresá tu número de matrícula';
  else if (matricula.length > 40) errors.matricula = 'Máximo 40 caracteres';

  if (!form.password) errors.password = 'Ingresá una contraseña';
  else if (
    form.password.length < 8 ||
    !/[A-Z]/.test(form.password) ||
    !/[a-z]/.test(form.password) ||
    !/[0-9]/.test(form.password)
  ) {
    errors.password = 'Mínimo 8 caracteres, con mayúscula, minúscula y número';
  }

  if (!form.confirmPassword) errors.confirmPassword = 'Repetí la contraseña';
  else if (form.confirmPassword !== form.password) errors.confirmPassword = 'Las contraseñas no coinciden';

  if (!form.consentimiento) {
    errors.consentimiento = 'Debés aceptar la política de privacidad para registrarte.';
  }

  return errors;
}

const inputClass =
  'w-full rounded-lg border border-maps-border bg-white px-3 py-2.5 text-sm text-maps-heading transition focus:border-maps-brand focus:outline-none focus:ring-2 focus:ring-maps-brand/20';
const labelClass = 'text-xs font-semibold uppercase tracking-wider text-maps-muted';
const errorClass = 'text-xs text-rose-600';

export function RegisterPage() {
  const formId = useId();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const submitLockRef = useRef(false);

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }

  function fieldId(key: keyof FormState) {
    return `${formId}-${key}`;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;

    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload: RegisterProducerBody = {
      nombre: form.nombre.trim(),
      apellido: form.apellido.trim(),
      dni: form.dni.replace(/[.\s]/g, ''),
      email: form.email.trim(),
      telefono: form.telefono.trim(),
      localidad: form.localidad.trim(),
      direccion: form.direccion.trim(),
      matricula: form.matricula.trim(),
      password: form.password,
      confirmPassword: form.confirmPassword,
      consentimiento: true,
      website: form.website,
    };

    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await registerProducer(payload);
      setSuccess(true);
    } catch (err) {
      if (isAxiosError(err) && err.response) {
        setSubmitError(
          getApiErrorMessage(err, 'No pudimos procesar tu registro. Intentá nuevamente.'),
        );
      } else {
        setSubmitError('Error de red. Comprobá tu conexión e intentá de nuevo.');
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <AuthLayout>
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-maps-brand/10 text-maps-brand">
            <CheckIcon />
          </span>
          <h2 className="text-2xl font-bold tracking-tight text-maps-heading">
            ¡Registro recibido!
          </h2>
          <p className="max-w-sm text-base leading-6 text-maps-body">
            Tu solicitud de registro fue recibida. Nuestro equipo revisará tus datos antes de
            habilitar tu acceso a la plataforma.
          </p>
          <p className="max-w-sm text-sm leading-6 text-maps-muted">
            Si ya tenías una cuenta o una solicitud con este correo, DNI o matrícula,{' '}
            {MAPS_WHATSAPP_NUMBER ? (
              <a
                href={getWhatsappLink(MAPS_WHATSAPP_NUMBER)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-maps-brand underline hover:text-maps-brand-hover"
              >
                contactate con nuestro equipo
              </a>
            ) : (
              'contactate con nuestro equipo'
            )}{' '}
            para que podamos ayudarte.
          </p>
          <Link
            to="/login"
            className="mt-2 inline-flex h-12 items-center justify-center rounded-lg bg-maps-brand px-6 font-semibold text-white shadow-cta transition hover:bg-maps-brand-hover focus:outline-none focus:ring-2 focus:ring-maps-brand/40"
          >
            Ir al inicio de sesión
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="flex flex-col gap-6">
        <Link
          to="/login"
          className="inline-flex w-fit items-center gap-1.5 rounded text-sm font-medium text-maps-muted transition hover:text-maps-brand focus:outline-none focus:ring-2 focus:ring-maps-brand/40"
        >
          <BackArrowIcon />
          Volver al inicio de sesión
        </Link>

        <header>
          <h2 className="text-3xl font-bold tracking-tight text-maps-heading">Creá tu cuenta</h2>
          <p className="mt-2 text-base leading-6 text-maps-body">
            Completá tus datos para solicitar el acceso como productor. Un administrador revisará tu
            solicitud antes de habilitarte.
          </p>
        </header>

        <form className="flex flex-col gap-5" onSubmit={(e) => void handleSubmit(e)} noValidate>
          {submitError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
            >
              {submitError}
            </div>
          ) : null}

          {/* Honeypot anti-bot: invisible y fuera del tab-order. */}
          <div
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}
          >
            <label htmlFor={fieldId('website')}>No completar este campo</label>
            <input
              id={fieldId('website')}
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form.website}
              onChange={(e) => updateField('website', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field
              id={fieldId('nombre')}
              label="Nombre"
              value={form.nombre}
              error={errors.nombre}
              autoComplete="given-name"
              onChange={(v) => updateField('nombre', v)}
            />
            <Field
              id={fieldId('apellido')}
              label="Apellido"
              value={form.apellido}
              error={errors.apellido}
              autoComplete="family-name"
              onChange={(v) => updateField('apellido', v)}
            />
            <Field
              id={fieldId('dni')}
              label="DNI"
              value={form.dni}
              error={errors.dni}
              inputMode="numeric"
              autoComplete="off"
              onChange={(v) => updateField('dni', v)}
            />
            <Field
              id={fieldId('matricula')}
              label="Número de matrícula"
              value={form.matricula}
              error={errors.matricula}
              autoComplete="off"
              onChange={(v) => updateField('matricula', v)}
            />
            <Field
              id={fieldId('email')}
              label="Correo electrónico"
              value={form.email}
              error={errors.email}
              type="email"
              autoComplete="email"
              onChange={(v) => updateField('email', v)}
            />
            <Field
              id={fieldId('telefono')}
              label="Teléfono"
              value={form.telefono}
              error={errors.telefono}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              onChange={(v) => updateField('telefono', v)}
            />
            <Field
              id={fieldId('localidad')}
              label="Localidad"
              value={form.localidad}
              error={errors.localidad}
              autoComplete="address-level2"
              onChange={(v) => updateField('localidad', v)}
            />
            <Field
              id={fieldId('direccion')}
              label="Dirección"
              value={form.direccion}
              error={errors.direccion}
              autoComplete="street-address"
              onChange={(v) => updateField('direccion', v)}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <PasswordField
              id={fieldId('password')}
              label="Contraseña"
              value={form.password}
              error={errors.password}
              visible={showPassword}
              onToggle={() => setShowPassword((s) => !s)}
              autoComplete="new-password"
              onChange={(v) => updateField('password', v)}
              hint="Mínimo 8 caracteres, con mayúscula, minúscula y número."
            />
            <PasswordField
              id={fieldId('confirmPassword')}
              label="Confirmar contraseña"
              value={form.confirmPassword}
              error={errors.confirmPassword}
              visible={showConfirm}
              onToggle={() => setShowConfirm((s) => !s)}
              autoComplete="new-password"
              onChange={(v) => updateField('confirmPassword', v)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-start gap-3">
              <input
                id={fieldId('consentimiento')}
                type="checkbox"
                checked={form.consentimiento}
                onChange={(e) => updateField('consentimiento', e.target.checked)}
                aria-invalid={Boolean(errors.consentimiento)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-maps-brand"
              />
              <label htmlFor={fieldId('consentimiento')} className="cursor-pointer text-sm text-maps-body">
                Acepto la{' '}
                <Link
                  to="/privacidad"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-maps-brand underline hover:text-maps-brand-hover"
                >
                  política de privacidad
                </Link>{' '}
                y que mis datos sean utilizados para gestionar y
                evaluar mi solicitud de registro.
              </label>
            </div>
            {errors.consentimiento ? <span className={errorClass}>{errors.consentimiento}</span> : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-12 w-full rounded-lg bg-maps-brand font-semibold text-white shadow-cta transition hover:bg-maps-brand-hover focus:outline-none focus:ring-2 focus:ring-maps-brand focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {submitting ? 'Enviando…' : 'Enviar solicitud de registro'}
          </button>

          <p className="text-center text-sm text-maps-muted">
            ¿Ya tenés una cuenta?{' '}
            <Link to="/login" className="font-medium text-maps-brand hover:text-maps-brand-hover">
              Iniciá sesión
            </Link>
          </p>
        </form>
      </div>
    </AuthLayout>
  );
}

type FieldProps = {
  id: string;
  label: string;
  value: string;
  error?: string;
  type?: string;
  inputMode?: 'numeric' | 'tel' | 'text';
  autoComplete?: string;
  onChange: (value: string) => void;
};

function Field({ id, label, value, error, type = 'text', inputMode, autoComplete, onChange }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
        <span className="ml-0.5 text-rose-500">*</span>
      </label>
      <input
        id={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        className={inputClass}
      />
      {error ? <span className={errorClass}>{error}</span> : null}
    </div>
  );
}

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  error?: string;
  visible: boolean;
  onToggle: () => void;
  autoComplete?: string;
  hint?: string;
  onChange: (value: string) => void;
};

function PasswordField({
  id,
  label,
  value,
  error,
  visible,
  onToggle,
  autoComplete,
  hint,
  onChange,
}: PasswordFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
        <span className="ml-0.5 text-rose-500">*</span>
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          className={`${inputClass} pr-11`}
        />
        <button
          type="button"
          onClick={onToggle}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-maps-muted transition hover:text-maps-heading focus:outline-none focus:ring-2 focus:ring-maps-brand/40"
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {error ? (
        <span className={errorClass}>{error}</span>
      ) : hint ? (
        <span className="text-xs text-maps-muted">{hint}</span>
      ) : null}
    </div>
  );
}

function BackArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M19 12H5" />
      <path d="M12 19l-7-7 7-7" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width="20" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="20" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </svg>
  );
}
