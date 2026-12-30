import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { api } from '../api';
import { ErrorNote, Status } from '../components';
import { formatDate } from '../format';
import { POLL_MS } from '../realtime';

export function HomePage() {
  const stats = useQuery({
    queryKey: ['stats'],
    queryFn: api.getStats,
    refetchInterval: ({ state }) => (state.data?.pending ? POLL_MS : false),
  });
  const recent = useQuery({
    queryKey: ['documents', 'recent'],
    queryFn: () => api.listDocuments({ limit: 5 }),
    refetchInterval: ({ state }) =>
      state.data?.data.some((doc) => doc.status === 'PROCESSING') ? POLL_MS : false,
  });
  const { data } = stats;

  return (
    <main className="page">
      <h1>Inicio</h1>
      <ErrorNote error={stats.error ?? recent.error} />
      {data && (
        <dl className="stats">
          <div>
            <dt>Documentos</dt>
            <dd>{data.total}</dd>
          </div>
          <div>
            <dt>Listos</dt>
            <dd>{data.ready}</dd>
          </div>
          <div>
            <dt>Pendientes</dt>
            <dd>{data.pending}</dd>
          </div>
          <div>
            <dt>Con errores</dt>
            <dd>{data.failed}</dd>
          </div>
        </dl>
      )}
      {recent.data?.total === 0 && (
        <div className="empty">
          <p>Todavía no hay documentos. Subí uno y después preguntale lo que necesites.</p>
          <Link to="/documentos" className="button primary">
            Subir documentos
          </Link>
        </div>
      )}
      {recent.data && recent.data.total > 0 && (
        <>
          <div className="section">
            <h2>Documentos recientes</h2>
            <Link to="/documentos">Ver todos</Link>
          </div>
          <ul className="docs">
            {recent.data.data.map((doc) => (
              <li key={doc.id}>
                <Link to={`/documentos/${doc.id}`}>{doc.title}</Link>
                <Status value={doc.status} />
                <span className="muted">{formatDate(doc.createdAt)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
