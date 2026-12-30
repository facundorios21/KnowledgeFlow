import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { api, type AdminUser } from '../api';
import { ErrorNote, Pager, Status } from '../components';
import { formatDate, formatSize } from '../format';

export function AdminPage() {
  const [userPage, setUserPage] = useState(1);
  const [documentPage, setDocumentPage] = useState(1);
  const [owner, setOwner] = useState<AdminUser>();

  const metrics = useQuery({ queryKey: ['admin', 'metrics'], queryFn: api.getMetrics });
  const users = useQuery({
    queryKey: ['admin', 'users', userPage],
    queryFn: () => api.listUsers(userPage),
    placeholderData: keepPreviousData,
  });
  const documents = useQuery({
    queryKey: ['admin', 'documents', documentPage, owner?.id],
    queryFn: () => api.listAllDocuments(documentPage, owner?.id),
    placeholderData: keepPreviousData,
  });
  const choose = (user?: AdminUser) => {
    setOwner(user);
    setDocumentPage(1);
  };
  const { data } = metrics;

  return (
    <main className="page">
      <h1>Administración</h1>
      <ErrorNote error={metrics.error ?? users.error ?? documents.error} />
      {data && (
        <dl className="stats">
          <div>
            <dt>Usuarios</dt>
            <dd>{data.users}</dd>
          </div>
          <div>
            <dt>Documentos</dt>
            <dd>{data.documents.total}</dd>
          </div>
          <div>
            <dt>Con errores</dt>
            <dd>{data.documents.failed}</dd>
          </div>
          <div>
            <dt>Espacio usado</dt>
            <dd>{formatSize(data.storedBytes)}</dd>
          </div>
          <div>
            <dt>Conversaciones</dt>
            <dd>{data.conversations}</dd>
          </div>
          <div>
            <dt>Preguntas en 7 días</dt>
            <dd>{data.questionsLastWeek}</dd>
          </div>
        </dl>
      )}

      <div className="section">
        <h2>Usuarios</h2>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Rol</th>
              <th className="num">Documentos</th>
              <th className="num">Espacio</th>
            </tr>
          </thead>
          <tbody>
            {users.data?.data.map((user) => (
              <tr key={user.id}>
                <td>
                  <button className="link" onClick={() => choose(user)}>
                    {user.name}
                  </button>
                  <small>{user.email}</small>
                </td>
                <td>{user.role === 'ADMIN' ? 'Administrador' : 'Usuario'}</td>
                <td className="num">{user.documents}</td>
                <td className="num">{formatSize(user.storedBytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {users.data && (
        <Pager page={userPage} totalPages={users.data.totalPages} onChange={setUserPage} />
      )}

      <div className="section">
        <h2>{owner ? `Documentos de ${owner.name}` : 'Documentos de todos'}</h2>
        {owner && <button onClick={() => choose()}>Ver todos</button>}
      </div>
      {documents.data?.total === 0 && <p className="muted">No hay documentos.</p>}
      <ul className="docs">
        {documents.data?.data.map((doc) => (
          <li key={doc.id}>
            <Link to={`/documentos/${doc.id}`}>{doc.title}</Link>
            <Status value={doc.status} />
            <span className="muted">
              {doc.ownerName ?? 'Usuario borrado'} · {formatDate(doc.createdAt)} ·{' '}
              {formatSize(doc.size)}
            </span>
          </li>
        ))}
      </ul>
      {documents.data && (
        <Pager
          page={documentPage}
          totalPages={documents.data.totalPages}
          onChange={setDocumentPage}
        />
      )}
    </main>
  );
}
