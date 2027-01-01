import type { ReactNode } from 'react';
import { MAPS_WHATSAPP_NUMBER, getWhatsappLink } from '@/shared/lib/producerContact';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold text-maps-heading">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Texto que acepta el productor en `/registro`. Si cambia de forma sustancial,
 * incrementar `REGISTRO_PRIVACY_VERSION` en el backend.
 */
export function PrivacyPolicyPage() {
  return (
    <div className="bg-maps-surface px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <article className="mx-auto flex max-w-3xl flex-col gap-8 rounded-2xl bg-white p-6 text-base leading-7 text-maps-body shadow-card sm:p-10">
        <header>
          <h1 className="text-3xl font-bold tracking-tight text-maps-heading sm:text-4xl">
            Política de privacidad
          </h1>
          <p className="mt-2 text-maps-muted">
            Cómo usa MAPS Asesores los datos que cargás al registrarte como productor.
          </p>
        </header>

        <Section title="Qué datos pedimos">
          <p>
            Nombre, apellido, DNI, número de matrícula, correo electrónico, teléfono, localidad y
            dirección. También elegís una contraseña, que guardamos cifrada de forma irreversible, y
            registramos la fecha en la que aceptaste esta política.
          </p>
        </Section>

        <Section title="Para qué los usamos">
          <p>
            Para revisar tu solicitud, crear y administrar tu cuenta, y mostrar tu perfil profesional
            si la solicitud se aprueba.
          </p>
        </Section>

        <Section title="Quién puede verlos">
          <p>
            Los administradores de MAPS Asesores ven todos los datos de la solicitud, excepto la
            contraseña. Mientras no esté aprobada, nada de lo que cargaste se muestra en el sitio.
          </p>
          <p>
            Una vez aprobada, tu perfil público y el mapa de asesores pueden mostrar tu nombre,
            matrícula, teléfono, localidad, dirección y ubicación, junto con lo que agregues después
            a tu perfil. Tu DNI y tu correo de acceso no se publican.
          </p>
          <p>
            Para ubicarte en el mapa, enviamos la dirección que cargaste al servicio de
            geolocalización de OpenStreetMap (Nominatim), sin tu nombre ni otros datos personales.
          </p>
        </Section>

        <Section title="Tus derechos">
          <p>
            Podés pedir el acceso, la corrección o la eliminación de tus datos, según la Ley 25.326 de
            Protección de los Datos Personales. La Agencia de Acceso a la Información Pública es el
            organismo que recibe los reclamos por incumplimiento de esa ley.
          </p>
          <p>
            {MAPS_WHATSAPP_NUMBER ? (
              <>
                Para hacerlo,{' '}
                <a
                  href={getWhatsappLink(MAPS_WHATSAPP_NUMBER)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-maps-brand underline hover:text-maps-brand-hover"
                >
                  escribinos por WhatsApp
                </a>
                .
              </>
            ) : (
              'Para hacerlo, contactate con el equipo de MAPS Asesores.'
            )}
          </p>
        </Section>
      </article>
    </div>
  );
}
