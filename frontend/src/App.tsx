import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router';

import { getUserName, isAdmin, keycloak, startAuth } from './auth';
import { AdminPage } from './pages/AdminPage';
import { ChatPage } from './pages/ChatPage';
import { DocumentPage } from './pages/DocumentPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { HomePage } from './pages/HomePage';
import { SearchPage } from './pages/SearchPage';
import { Welcome } from './pages/Welcome';
import { useRealtime } from './realtime';

type Session = 'loading' | 'in' | 'out' | 'error';

export function App() {
  const [session, setSession] = useState<Session>('loading');

  useEffect(() => {
    startAuth().then(
      (authenticated) => setSession(authenticated ? 'in' : 'out'),
      () => setSession('error'),
    );
  }, []);

  useRealtime(session === 'in');

  if (session === 'loading') return <p className="splash">Cargando…</p>;
  if (session !== 'in') return <Welcome failed={session === 'error'} />;

  return (
    <div className="app">
      <header className="top">
        <Link to="/" className="brand">
          Knowledge<mark>Flow</mark>
        </Link>
        <nav aria-label="Principal">
          <NavLink to="/" end>
            Inicio
          </NavLink>
          <NavLink to="/documentos">Documentos</NavLink>
          <NavLink to="/buscar">Buscar</NavLink>
          <NavLink to="/chat">Chat</NavLink>
          {isAdmin() && <NavLink to="/admin">Administración</NavLink>}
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
        <Route path="/" element={<HomePage />} />
        <Route path="/buscar" element={<SearchPage />} />
        {isAdmin() && <Route path="/admin" element={<AdminPage />} />}
        <Route path="/documentos" element={<DocumentsPage />} />
        <Route path="/documentos/:id" element={<DocumentPage />} />
        <Route path="/chat/:id?" element={<ChatPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
