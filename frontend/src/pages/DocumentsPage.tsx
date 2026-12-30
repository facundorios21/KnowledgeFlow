import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState, type DragEvent } from 'react';
import { Link } from 'react-router';

import { api, type DocumentStatus } from '../api';
import { ErrorNote, Status } from '../components';
import { errorText, explain } from '../errors';
import { formatDate, formatSize } from '../format';

const MAX_SIZE_MB = 15;

export function DocumentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<DocumentStatus | ''>('');
  const [page, setPage] = useState(1);
  const filters = { search: useDeferredValue(search.trim()), status, page, limit: 20 };

  const documents = useQuery({
    queryKey: ['documents', filters],
    queryFn: () => api.listDocuments(filters),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.data.some((doc) => doc.status === 'PROCESSING') ? 1500 : false,
  });

  const [uploading, setUploading] = useState(0);
  const [failures, setFailures] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  const upload = async (files: File[]) => {
    setFailures([]);
    setUploading((count) => count + files.length);
    // One at a time: a file that fails does not stop the others
    for (const file of files) {
      try {
        if (file.size > MAX_SIZE_MB * 1024 * 1024) {
          throw new Error(`Supera los ${MAX_SIZE_MB} MB.`);
        }
        await api.uploadDocument(file);
      } catch (error) {
        const reason = error instanceof Error && error.constructor === Error ? error.message : errorText(error);
        setFailures((previous) => [...previous, `${file.name}: ${reason}`]);
      }
      setUploading((count) => count - 1);
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    }
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void upload([...event.dataTransfer.files]);
  };

  const { data } = documents;
  const filtered = Boolean(filters.search || status);

  return (
    <main className="page">
      <h1>Documentos</h1>

      <label
        className={dragging ? 'drop over' : 'drop'}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <input
          type="file"
          multiple
          accept=".pdf,.docx,.txt"
          onChange={(event) => {
            void upload([...(event.target.files ?? [])]);
            event.target.value = ''; // so the same file can be chosen again
          }}
        />
        <strong>{uploading > 0 ? `Subiendo ${uploading}…` : 'Subir documentos'}</strong>
        <span>Elegí o arrastrá archivos PDF, DOCX o TXT de hasta {MAX_SIZE_MB} MB</span>
      </label>
      {failures.map((failure, index) => (
        <p key={index} className="error" role="alert">
          {failure}
        </p>
      ))}

      <div className="filters">
        <input
          type="search"
          aria-label="Buscar documentos"
          placeholder="Buscar por título, descripción o etiqueta"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Estado"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as DocumentStatus | '');
            setPage(1);
          }}
        >
          <option value="">Todos los estados</option>
          <option value="READY">Listos</option>
          <option value="PROCESSING">Procesando</option>
          <option value="FAILED">Con errores</option>
        </select>
      </div>

      <ErrorNote error={documents.error} />
      {documents.isPending && <p className="muted">Cargando documentos…</p>}
      {data?.total === 0 && (
        <p className="empty">
          {filtered
            ? 'Ningún documento coincide con la búsqueda.'
            : 'Todavía no subiste documentos. Cuando uno esté listo, vas a poder consultarlo en el chat.'}
        </p>
      )}
      {data && data.total > 0 && (
        <ul className="docs">
          {data.data.map((doc) => (
            <li key={doc.id}>
              <Link to={`/documentos/${doc.id}`}>{doc.title}</Link>
              <Status value={doc.status} />
              <span className="muted">
                {formatDate(doc.createdAt)} · {formatSize(doc.size)}
                {doc.tags.length > 0 && ` · ${doc.tags.join(', ')}`}
              </span>
              {doc.status === 'FAILED' && (
                <span className="reason">
                  {explain(doc.processingError ?? '') ?? 'No se pudo procesar el archivo.'}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && data.totalPages > 1 && (
        <div className="row pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Anterior
          </button>
          <span>
            Página {data.page} de {data.totalPages}
          </span>
          <button disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>
            Siguiente
          </button>
        </div>
      )}
    </main>
  );
}
