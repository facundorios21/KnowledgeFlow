import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api } from '../api';
import { ErrorNote } from '../components';

const MAX_LENGTH = 1000;

export function SearchPage() {
  // In the address, so that going back from a document shows the same results
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const [draft, setDraft] = useState(query);

  const results = useQuery({
    queryKey: ['search', query],
    queryFn: () => api.searchFragments(query),
    enabled: query !== '',
    // Each search spends quota: it is not repeated by itself
    staleTime: Infinity,
    retry: false,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = draft.trim();
    if (!next) return;
    if (next === query) void results.refetch();
    else setParams({ q: next });
  };

  return (
    <main className="page">
      <h1>Buscar por significado</h1>
      <p className="muted">
        Muestra los fragmentos más parecidos a lo que buscás, aunque usen otras palabras. Los
        primeros son los más cercanos.
      </p>
      <form className="search" role="search" onSubmit={submit}>
        <input
          type="search"
          aria-label="Qué buscás"
          placeholder="Por ejemplo: cuántos días de descanso tengo"
          maxLength={MAX_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button className="primary" disabled={results.isFetching || !draft.trim()}>
          Buscar
        </button>
      </form>
      <ErrorNote error={results.error} />
      {results.isFetching && <p className="progress">Buscando en tus documentos…</p>}
      {!results.isFetching && results.data?.length === 0 && (
        <p className="empty">Todavía no hay documentos listos para buscar.</p>
      )}
      {!results.isFetching &&
        results.data?.map((source, index) => (
          <blockquote key={index}>
            {source.content}
            <footer>
              <Link to={`/documentos/${source.documentId}`}>{source.documentTitle}</Link>
              {source.pageNumber && ` · Página ${source.pageNumber}`}
            </footer>
          </blockquote>
        ))}
    </main>
  );
}
