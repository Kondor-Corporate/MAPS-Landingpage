import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RegisterPage } from '@/modules/auth/pages/RegisterPage';
import { useAuthStore } from '@/store/authStore';
import { API_BASE, server } from '@/tests/mocks/server';

type CapturedBody = Record<string, unknown>;

/** Handler de éxito (201) que captura el cuerpo recibido y cuenta las llamadas. */
function registerSuccessHandler() {
  const calls: CapturedBody[] = [];
  const handler = http.post(`${API_BASE}/auth/register`, async ({ request }) => {
    calls.push((await request.json()) as CapturedBody);
    return HttpResponse.json({ data: null, message: 'OK', error: null }, { status: 201 });
  });
  return { handler, calls };
}

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/registro']}>
      <Routes>
        <Route path="/registro" element={<RegisterPage />} />
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const VALID = {
  nombre: 'Lucía',
  apellido: 'Fernández',
  dni: '30111222',
  matricula: 'MP-7788',
  email: 'lucia.fernandez@example.com',
  telefono: '3415551234',
  localidad: 'Rosario',
  direccion: 'Bv. Oroño 1234',
  password: 'Secreta123',
};

/** Completa el formulario con datos válidos (sin enviar). */
async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^nombre/i), VALID.nombre);
  await user.type(screen.getByLabelText(/^apellido/i), VALID.apellido);
  await user.type(screen.getByLabelText(/^dni/i), VALID.dni);
  await user.type(screen.getByLabelText(/matrícula/i), VALID.matricula);
  await user.type(screen.getByLabelText(/correo electrónico/i), VALID.email);
  await user.type(screen.getByLabelText(/^teléfono/i), VALID.telefono);
  await user.type(screen.getByLabelText(/^localidad/i), VALID.localidad);
  await user.type(screen.getByLabelText(/^dirección/i), VALID.direccion);
  await user.type(screen.getByLabelText(/^contraseña/i), VALID.password);
  await user.type(screen.getByLabelText(/confirmar contraseña/i), VALID.password);
  await user.click(screen.getByRole('checkbox'));
}

function getSubmit() {
  return screen.getByRole('button', { name: /enviar solicitud de registro/i });
}

describe('RegisterPage', () => {
  it('renderiza el formulario con todos los campos obligatorios', () => {
    renderRegister();
    expect(screen.getByRole('heading', { name: /creá tu cuenta/i })).toBeInTheDocument();
    for (const label of [
      /^nombre/i,
      /^apellido/i,
      /^dni/i,
      /matrícula/i,
      /correo electrónico/i,
      /^teléfono/i,
      /^localidad/i,
      /^dirección/i,
      /^contraseña/i,
      /confirmar contraseña/i,
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(getSubmit()).toBeInTheDocument();
  });

  it('muestra errores de campos obligatorios y no hace petición HTTP', async () => {
    const { handler, calls } = registerSuccessHandler();
    server.use(handler);
    const user = userEvent.setup();
    renderRegister();

    await user.click(getSubmit());

    expect(await screen.findByText('Ingresá tu nombre')).toBeInTheDocument();
    expect(screen.getByText('Ingresá tu apellido')).toBeInTheDocument();
    expect(screen.getByText('Ingresá tu DNI')).toBeInTheDocument();
    expect(screen.getByText('Ingresá tu número de matrícula')).toBeInTheDocument();
    expect(screen.getByText('Ingresá tu correo electrónico')).toBeInTheDocument();
    expect(
      screen.getByText('Debés aceptar la política de privacidad para registrarte.'),
    ).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('valida formato de correo, DNI y matrícula', async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/correo electrónico/i), 'no-es-un-email');
    await user.type(screen.getByLabelText(/^dni/i), '123');
    await user.type(screen.getByLabelText(/matrícula/i), 'x'.repeat(41));
    await user.click(getSubmit());

    expect(await screen.findByText('Email inválido')).toBeInTheDocument();
    expect(screen.getByText('DNI inválido (7 a 9 dígitos)')).toBeInTheDocument();
    expect(screen.getByText('Máximo 40 caracteres')).toBeInTheDocument();
  });

  it('valida la contraseña débil y la confirmación que no coincide', async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/^contraseña/i), 'debil');
    await user.type(screen.getByLabelText(/confirmar contraseña/i), 'otra');
    await user.click(getSubmit());

    expect(
      await screen.findByText('Mínimo 8 caracteres, con mayúscula, minúscula y número'),
    ).toBeInTheDocument();
    expect(screen.getByText('Las contraseñas no coinciden')).toBeInTheDocument();
  });

  it('alterna la visibilidad de la contraseña', async () => {
    const user = userEvent.setup();
    renderRegister();

    const passwordInput = screen.getByLabelText(/^contraseña/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    // El primer toggle corresponde al campo "Contraseña".
    await user.click(screen.getAllByRole('button', { name: /mostrar contraseña/i })[0]);
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /ocultar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('envía los datos normalizados y muestra el mensaje de solicitud pendiente', async () => {
    const { handler, calls } = registerSuccessHandler();
    server.use(handler);
    const user = userEvent.setup();
    renderRegister();

    // DNI con puntos/espacios y campos con espacios → se normalizan antes de enviar.
    await user.type(screen.getByLabelText(/^nombre/i), '  Lucía  ');
    await user.type(screen.getByLabelText(/^apellido/i), 'Fernández');
    await user.type(screen.getByLabelText(/^dni/i), '30.111.222');
    await user.type(screen.getByLabelText(/matrícula/i), VALID.matricula);
    await user.type(screen.getByLabelText(/correo electrónico/i), '  lucia.fernandez@example.com  ');
    await user.type(screen.getByLabelText(/^teléfono/i), VALID.telefono);
    await user.type(screen.getByLabelText(/^localidad/i), VALID.localidad);
    await user.type(screen.getByLabelText(/^dirección/i), VALID.direccion);
    await user.type(screen.getByLabelText(/^contraseña/i), VALID.password);
    await user.type(screen.getByLabelText(/confirmar contraseña/i), VALID.password);
    await user.click(screen.getByRole('checkbox'));
    await user.click(getSubmit());

    expect(await screen.findByText(/registro recibido/i)).toBeInTheDocument();
    expect(
      screen.getByText(/nuestro equipo revisará tus datos antes de habilitar tu acceso/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/si ya tenías una cuenta o una solicitud con este correo, dni o matrícula/i),
    ).toBeInTheDocument();

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      nombre: 'Lucía',
      apellido: 'Fernández',
      dni: '30111222',
      email: 'lucia.fernandez@example.com',
      matricula: VALID.matricula,
      password: VALID.password,
      confirmPassword: VALID.password,
      consentimiento: true,
    });
  });

  it('enlaza la política de privacidad sin perder lo cargado en el formulario', () => {
    renderRegister();

    const link = screen.getByRole('link', { name: 'política de privacidad' });
    expect(link).toHaveAttribute('href', '/privacidad');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('no inicia sesión automáticamente tras un registro exitoso', async () => {
    server.use(registerSuccessHandler().handler);
    const user = userEvent.setup();
    renderRegister();

    await fillValidForm(user);
    await user.click(getSubmit());

    expect(await screen.findByText(/registro recibido/i)).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('previene envíos duplicados y muestra el estado de carga', async () => {
    let hits = 0;
    let resolve!: () => void;
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    server.use(
      http.post(`${API_BASE}/auth/register`, async () => {
        hits += 1;
        await pending;
        return HttpResponse.json({ data: null, message: 'OK', error: null }, { status: 201 });
      }),
    );

    const user = userEvent.setup();
    renderRegister();
    await fillValidForm(user);
    await user.click(getSubmit());

    const loadingButton = screen.getByRole('button', { name: /enviando/i });
    expect(loadingButton).toBeDisabled();

    // Reenviar el formulario mientras hay una petición en vuelo no dispara otra.
    fireEvent.submit(loadingButton.closest('form')!);
    expect(hits).toBe(1);

    resolve();
    expect(await screen.findByText(/registro recibido/i)).toBeInTheDocument();
  });

  it('muestra el mensaje de error del backend ante un fallo de la API', async () => {
    server.use(
      http.post(`${API_BASE}/auth/register`, () =>
        HttpResponse.json(
          { data: null, message: 'La matrícula ya está registrada.', error: null },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderRegister();

    await fillValidForm(user);
    await user.click(getSubmit());

    expect(await screen.findByRole('alert')).toHaveTextContent(/la matrícula ya está registrada/i);
    expect(screen.queryByText(/registro recibido/i)).not.toBeInTheDocument();
  });

  it('muestra un mensaje de red cuando la petición falla sin respuesta', async () => {
    server.use(http.post(`${API_BASE}/auth/register`, () => HttpResponse.error()));
    const user = userEvent.setup();
    renderRegister();

    await fillValidForm(user);
    await user.click(getSubmit());

    expect(await screen.findByRole('alert')).toHaveTextContent(/error de red/i);
  });

  it('permite volver al inicio de sesión mediante el enlace', async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.click(screen.getByRole('link', { name: /volver al inicio de sesión/i }));
    expect(screen.getByText('Login page')).toBeInTheDocument();
  });
});
