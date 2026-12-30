import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router';

import { getUserName, keycloak, startAuth } from './auth';
import { ChatPage } from './pages/ChatPage';
import { DocumentPage } from './pages/DocumentPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { Welcome } from './pages/Welcome';

type Session = 'loading' | 'in' | 'out' | 'error';

export function App() {
  const [session, setSession] = useState<Session>('loading');

  useEffect(() => {
    startAuth().then(
      (authenticated) => setSession(authenticated ? 'in' : 'out'),
      () => setSession('error'),
    );
  }, []);

  if (session === 'loading') return <p className="splash">Cargando…</p>;
  if (session !== 'in') return <Welcome failed={session === 'error'} />;

  return (
    <div className="app">
      <header className="top">
        <Link to="/" className="brand">
          Knowledge<mark>Flow</mark>
        </Link>
        <nav aria-label="Principal">
          <NavLink to="/documentos">Documentos</NavLink>
          <NavLink to="/chat">Chat</NavLink>
        </nav>
        <span className="who">{getUserName()}</span>
        <button
          className="quiet"
          onClick={() => void keycloak.logout({ redirectUri: `${location.origin}/` })}
        >
          Salir
        </button>
      </header>
      <Routes>
        <Route path="/documentos" element={<DocumentsPage />} />
        <Route path="/documentos/:id" element={<DocumentPage />} />
        <Route path="/chat/:id?" element={<ChatPage />} />
        <Route path="*" element={<Navigate to="/documentos" replace />} />
      </Routes>
    </div>
  );
}
