import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { POLL_MS } from '../realtime';
import { api, type Doc } from '../api';
import { ConfirmDelete, ErrorNote, Status } from '../components';
import { explain } from '../errors';
import { formatDate, formatSize } from '../format';

export function DocumentPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);

  const document = useQuery({
    queryKey: ['document', id],
    queryFn: () => api.getDocument(id),
    refetchInterval: ({ state }) => (state.data?.status === 'PROCESSING' ? POLL_MS : false),
  });
  const summary = useMutation({ mutationFn: () => api.summarizeDocument(id) });

  const store = (doc: Doc) => {
    queryClient.setQueryData(['document', id], doc);
    void queryClient.invalidateQueries({ queryKey: ['documents'] });
  };
  const reprocess = useMutation({
    mutationFn: () => api.reprocessDocument(id),
    onSuccess: (doc) => {
      summary.reset();
      store(doc);
    },
  });
  const update = useMutation({
    mutationFn: (changes: { title: string; tags: string[] }) => api.updateDocument(id, changes),
    onSuccess: (doc) => {
      store(doc);
      setEditing(false);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteDocument(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      void navigate('/documentos');
    },
  });

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const tags = String(form.get('tags')).split(',').map((tag) => tag.trim().toLowerCase());
    update.mutate({
      title: String(form.get('title')).trim(),
      tags: [...new Set(tags.filter(Boolean))],
    });
  };

  const doc = document.data;
  return (
    <main className="page">
      <Link to="/documentos" className="back">
        Volver a documentos
      </Link>
      <ErrorNote error={document.error} />
      {document.isPending && <p className="muted">Cargando…</p>}
      {doc && (
        <>
          {editing ? (
            <form className="edit" onSubmit={save}>
              <label>
                Título
                <input name="title" defaultValue={doc.title} required maxLength={200} />
              </label>
              <label>
                Etiquetas, separadas por comas
                <input name="tags" defaultValue={doc.tags.join(', ')} />
              </label>
              <ErrorNote error={update.error} />
              <div className="row">
                <button className="primary" disabled={update.isPending}>
                  Guardar
                </button>
                <button type="button" onClick={() => setEditing(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <h1>{doc.title}</h1>
          )}

          <dl className="facts">
            <div>
              <dt>Estado</dt>
              <dd>
                <Status value={doc.status} />
              </dd>
            </div>
            <div>
              <dt>Archivo</dt>
              <dd>{doc.fileName}</dd>
            </div>
            <div>
              <dt>Subido</dt>
              <dd>{formatDate(doc.createdAt)}</dd>
            </div>
            <div>
              <dt>Tamaño</dt>
              <dd>
                {formatSize(doc.size)}
                {doc.pageCount ? `, ${doc.pageCount} páginas` : ''}
              </dd>
            </div>
            {doc.tags.length > 0 && (
              <div>
                <dt>Etiquetas</dt>
                <dd>{doc.tags.join(', ')}</dd>
              </div>
            )}
          </dl>

          {doc.status === 'FAILED' && (
            <p className="error">
              {explain(doc.processingError ?? '') ?? 'No se pudo procesar el archivo.'}
            </p>
          )}
          {doc.status === 'PROCESSING' && (
            <p className="muted">Se está leyendo el documento. Suele tardar unos segundos.</p>
          )}

          <div className="row">
            {doc.status === 'READY' && (
              <>
                <Link className="button primary" to={`/chat?doc=${doc.id}`}>
                  Preguntar sobre este documento
                </Link>
                {!summary.data && (
                  <button disabled={summary.isPending} onClick={() => summary.mutate()}>
                    {summary.isPending ? 'Resumiendo…' : 'Ver resumen'}
                  </button>
                )}
              </>
            )}
            {!editing && <button onClick={() => setEditing(true)}>Editar</button>}
            {doc.status !== 'PROCESSING' && (
              <button disabled={reprocess.isPending} onClick={() => reprocess.mutate()}>
                Volver a procesar
              </button>
            )}
            <button className="danger" onClick={() => setConfirming(true)}>
              Borrar
            </button>
          </div>
          <ErrorNote error={summary.error ?? reprocess.error} />
          {summary.data && (
            <section className="summary">
              <h2>Resumen</h2>
              <p>{summary.data.summary}</p>
            </section>
          )}
          {confirming && (
            <ConfirmDelete
              title={`¿Borrar "${doc.title}"?`}
              busy={remove.isPending}
              error={remove.error}
              onConfirm={() => remove.mutate()}
              onClose={() => setConfirming(false)}
            >
              Se borra el archivo y deja de usarse en el chat. No se puede deshacer.
            </ConfirmDelete>
          )}
        </>
      )}
    </main>
  );
}
