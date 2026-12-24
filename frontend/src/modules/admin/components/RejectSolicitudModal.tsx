import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal } from '@/shared/components/Modal';
import { Button } from '@/shared/components/Button';
import type { AdminProducer } from '@/modules/admin/types/adminProducer';

type Props = {
  solicitud: AdminProducer | null;
  onClose: () => void;
  onConfirm: (motivo: string) => Promise<void>;
};

const MIN_MOTIVO = 3;
const MAX_MOTIVO = 500;

export function RejectSolicitudModal({ solicitud, onClose, onConfirm }: Props) {
  const isOpen = solicitud !== null;
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setMotivo('');
    setError(null);
    setSubmitError(null);
    setBusy(false);
    lockRef.current = false;
  }, [isOpen]);

  function close() {
    if (busy || lockRef.current) return;
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || lockRef.current) return;

    const trimmed = motivo.trim();
    if (trimmed.length < MIN_MOTIVO) {
      setError(`Indicá un motivo de rechazo (mínimo ${MIN_MOTIVO} caracteres).`);
      return;
    }
    if (trimmed.length > MAX_MOTIVO) {
      setError(`Máximo ${MAX_MOTIVO} caracteres.`);
      return;
    }

    lockRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      await onConfirm(trimmed);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No se pudo rechazar la solicitud.');
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={close} maxWidth="max-w-md" ariaLabel="Rechazar solicitud de registro">
      {solicitud ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col">
          <div className="flex flex-col gap-4 px-6 py-5">
            <header className="pr-10">
              <h2 className="text-lg font-bold text-maps-heading">Rechazar solicitud</h2>
              <p className="text-sm text-maps-muted">
                Vas a rechazar la solicitud de{' '}
                <strong className="text-maps-heading">
                  {solicitud.nombre} {solicitud.apellido}
                </strong>
                . El motivo queda registrado y no se muestra públicamente.
              </p>
            </header>

            {submitError ? (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {submitError}
              </p>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reject-motivo" className="text-xs font-semibold uppercase tracking-wider text-maps-muted">
                Motivo del rechazo<span className="ml-0.5 text-rose-500">*</span>
              </label>
              <textarea
                id="reject-motivo"
                rows={4}
                value={motivo}
                maxLength={MAX_MOTIVO}
                onChange={(e) => {
                  setMotivo(e.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={Boolean(error)}
                className="w-full resize-none rounded-lg border border-maps-border bg-white px-3 py-2 text-sm text-maps-heading transition focus:border-maps-brand focus:outline-none focus:ring-2 focus:ring-maps-brand/20"
                placeholder="Ej.: no se pudo verificar la matrícula informada."
              />
              {error ? <span className="text-xs text-rose-600">{error}</span> : null}
            </div>
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-maps-border bg-white px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" loading={busy} loadingText="Rechazando…">
              Rechazar solicitud
            </Button>
          </footer>
        </form>
      ) : null}
    </Modal>
  );
}
