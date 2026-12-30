import { useEffect, useRef, type ReactNode } from 'react';

import type { DocumentStatus } from './api';
import { errorText } from './errors';

const STATUS: Record<DocumentStatus, string> = {
  UPLOADING: 'Subiendo',
  PROCESSING: 'Procesando',
  READY: 'Listo',
  FAILED: 'Falló',
};

export function Status({ value }: { value: DocumentStatus }) {
  return <span className={`status ${value.toLowerCase()}`}>{STATUS[value]}</span>;
}

interface PagerProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

export function Pager({ page, totalPages, onChange }: PagerProps) {
  if (totalPages <= 1) return null;
  return (
    <div className="row pager">
      <button disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Anterior
      </button>
      <span>
        Página {page} de {totalPages}
      </span>
      <button disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Siguiente
      </button>
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  return error ? (
    <p className="error" role="alert">
      {errorText(error)}
    </p>
  ) : null;
}

interface ConfirmProps {
  title: string;
  children: ReactNode;
  busy: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}

/** Asks before deleting something that cannot be recovered. */
export function ConfirmDelete({ title, children, busy, error, onConfirm, onClose }: ConfirmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="confirm-title">
      <h2 id="confirm-title">{title}</h2>
      <p>{children}</p>
      <ErrorNote error={error} />
      <div className="row">
        <button onClick={onClose}>Cancelar</button>
        <button className="danger" disabled={busy} onClick={onConfirm}>
          {busy ? 'Borrando…' : 'Borrar'}
        </button>
      </div>
    </dialog>
  );
}
