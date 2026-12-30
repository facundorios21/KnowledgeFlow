import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorText, ApiError } from './errors';
import { formatSize } from './format';
import { AdminPage } from './pages/AdminPage';
import { ChatPage } from './pages/ChatPage';
import { DocumentPage } from './pages/DocumentPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { HomePage } from './pages/HomePage';
import { SearchPage } from './pages/SearchPage';
import { useRealtime } from './realtime';

vi.mock('./auth', () => ({ getToken: () => Promise.resolve('token') }));
const { listeners, socket } = vi.hoisted(() => {
  const listeners: Record<string, (reason?: string) => void> = {};
  const on = (event: string, listener: () => void) => (listeners[event] = listener);
  return { listeners, socket: { on, connect: vi.fn(), disconnect: vi.fn() } };
});
vi.mock('socket.io-client', () => ({ io: () => socket }));

const page = (data: object[]) => ({ data, total: data.length, page: 1, totalPages: 1 });
const doc = { id: 'd1', title: 'Reglamento', status: 'READY', tags: [], size: 2048, createdAt: '2026-12-30T00:00:00Z' };
const conversation = { id: 'c1', title: '¿Vacaciones?', documentIds: [], updatedAt: '' };
const source = { documentId: 'd1', documentTitle: 'Reglamento', chunkId: 'k1', pageNumber: 3, content: 'Son 14 días.', relevance: 0.9 };

type Route = (init: RequestInit) => [status: number, body: unknown];
const routes: Record<string, Route> = {};
const fetchMock = vi.fn((url: string, init: RequestInit) => {
  const path = url.split('/api/v1/')[1]!.split('?')[0]!;
  const [status, body] = routes[`${init.method} ${path}`]!(init);
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
});

function Realtime() {
  useRealtime(true);
  return null;
}

const open = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Realtime />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/buscar" element={<SearchPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/documentos" element={<DocumentsPage />} />
          <Route path="/documentos/:id" element={<DocumentPage />} />
          <Route path="/chat/:id?" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  Element.prototype.scrollIntoView = vi.fn();
  routes['GET documents'] = () => [200, page([doc])];
  routes['GET conversations'] = () => [200, page([])];
  routes['GET conversations/c1'] = () => [200, conversation];
});
afterEach(() => {
  cleanup();
  fetchMock.mockClear();
  localStorage.clear();
});

describe('chat', () => {
  const message = (id: string, role: string, content: string, sources: object[] = []) => ({ id, role, content, sources });

  it('shows the answer with its sources and continues the same conversation', async () => {
    const sent: unknown[] = [];
    routes['POST chat'] = ({ body }) => {
      sent.push(JSON.parse(body as string));
      const n = sent.length;
      return [200, {
        conversation,
        userMessage: message(`u${n}`, 'USER', `pregunta ${n}`),
        assistantMessage: message(`a${n}`, 'ASSISTANT', `respuesta ${n}`, n === 1 ? [source] : []),
      }];
    };
    open('/chat?doc=d1');
    await userEvent.type(screen.getByLabelText('Tu pregunta'), '¿Vacaciones?{Enter}');

    expect(await screen.findByText('respuesta 1')).toBeTruthy();
    expect(screen.getByText('1 fuente')).toBeTruthy();
    expect(screen.getByText(/Son 14 días/)).toBeTruthy();

    await userEvent.click(screen.getByLabelText(/Modo agente/));
    await userEvent.type(screen.getByLabelText('Tu pregunta'), '¿Y?{Enter}');
    expect(await screen.findByText('Sin información suficiente')).toBeTruthy();
    expect(sent).toEqual([
      { message: '¿Vacaciones?', mode: 'RAG', documentIds: ['d1'] },
      { message: '¿Y?', mode: 'AGENT', conversationId: 'c1' },
    ]);
  });

  it('gives the message back when it fails', async () => {
    routes['POST chat'] = () => [503, { message: 'Gemini is temporarily unavailable' }];
    open('/chat');
    const box = screen.getByLabelText<HTMLTextAreaElement>('Tu pregunta');
    await userEvent.type(box, 'hola{Enter}');
    expect((await screen.findByRole('alert')).textContent).toContain('Gemini no está respondiendo');
    expect(box.value).toBe('hola');
  });
});

describe('documents', () => {
  it('uploads every file even if one fails, and tells which', async () => {
    let uploads = 0;
    routes['POST documents'] = () =>
      ++uploads === 1 ? [400, { message: 'Corrupted or invalid PDF file' }] : [201, doc];
    open('/documentos');
    await screen.findByText('Reglamento');
    const files = ['a.pdf', 'b.pdf'].map((name) => new File(['x'], name, { type: 'application/pdf' }));
    await userEvent.upload(screen.getByLabelText(/Subir documentos/), files);

    expect((await screen.findByRole('alert')).textContent).toMatch(/^a\.pdf: .*dañado/);
    await vi.waitFor(() => expect(uploads).toBe(2));
  });
});

it('updates the home page when the server says that a document changed', async () => {
  routes['GET documents/stats'] = () => [200, { total: 7, ready: 4, pending: 2, failed: 1 }];
  open('/');
  expect((await screen.findByText('Pendientes')).nextSibling?.textContent).toBe('2');
  routes['GET documents/stats'] = () => [200, { total: 7, ready: 6, pending: 0, failed: 1 }];
  listeners.document!();
  await vi.waitFor(() =>
    expect(screen.getByText('Pendientes').nextSibling?.textContent).toBe('0'),
  );
});

it('connects again when the server closes the connection', () => {
  vi.useFakeTimers();
  open('/documentos');
  listeners.disconnect!('io server disconnect');
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  expect(socket.connect).toHaveBeenCalledOnce();
});

it('searches by meaning only when asked to', async () => {
  const search = vi.fn((): [number, unknown] => [200, [source]]);
  routes['POST documents/search'] = search;
  open('/buscar');
  await userEvent.type(screen.getByLabelText('Qué buscás'), 'descanso');
  expect(search).not.toHaveBeenCalled();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByText(/Son 14 días/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Reglamento' }).getAttribute('href')).toBe('/documentos/d1');
  expect(search).toHaveBeenCalledOnce();
});

it('shows the administrator the documents of one user', async () => {
  const stats = { total: 1, ready: 1, pending: 0, failed: 0 };
  const user = { id: 'u1', name: 'Ana', email: 'ana@x.com', role: 'USER', documents: 1, storedBytes: 2048 };
  routes['GET admin/metrics'] = () => [200, { users: 1, documents: stats, storedBytes: 2048, conversations: 0, questionsLastWeek: 3 }];
  routes['GET admin/activity'] = () => [200, [{ name: 'ai/chat', count: 3, errorCount: 1, averageMs: 1450, maxMs: 6200, inputTokens: 1200, outputTokens: 34, chunks: 0 }]];
  routes['GET admin/users'] = () => [200, page([user])];
  routes['GET admin/documents'] = () => [200, page([{ ...doc, ownerName: 'Ana' }])];
  open('/admin');
  await userEvent.click(await screen.findByRole('button', { name: 'Ana' }));
  expect(await screen.findByText('Documentos de Ana')).toBeTruthy();
  const row = screen.getByText('Respuestas con fuentes').closest('tr');
  expect(row?.textContent).toBe('Respuestas con fuentes311,5 s6,2 s1.234');
  expect(fetchMock.mock.calls.some(([url]) => url.endsWith('admin/documents?page=1&ownerId=u1'))).toBe(true);
});

describe('one document', () => {
  const failed = { ...doc, status: 'FAILED', processingError: 'The PDF is password-protected' };

  it('summarizes it', async () => {
    routes['GET documents/d1'] = () => [200, doc];
    routes['POST documents/d1/summarize'] = () => [200, { summary: 'Habla de vacaciones.' }];
    open('/documentos/d1');
    await userEvent.click(await screen.findByRole('button', { name: 'Ver resumen' }));
    expect(await screen.findByText('Habla de vacaciones.')).toBeTruthy();
  });

  it('says why it failed, and lets the user try again', async () => {
    routes['GET documents/d1'] = () => [200, failed];
    routes['POST documents/d1/process'] = () => [200, { ...doc, status: 'PROCESSING' }];
    open('/documentos/d1');
    expect(await screen.findByText(/tiene contraseña/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /procesar/i }));
    expect(await screen.findByText('Procesando')).toBeTruthy();
  });

  it('deletes it only after confirming', async () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    const remove = vi.fn((): [number, unknown] => [200, {}]);
    routes['GET documents/d1'] = () => [200, doc];
    routes['DELETE documents/d1'] = remove;
    open('/documentos/d1');
    await userEvent.click(await screen.findByRole('button', { name: 'Borrar' }));
    expect(remove).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar' }));
    expect(await screen.findByLabelText(/Subir documentos/)).toBeTruthy();
    expect(remove).toHaveBeenCalledOnce();
  });
});

it('explains errors in Spanish, without showing the internal text', () => {
  expect(errorText(new ApiError(0, ''))).toContain('conectar');
  expect(errorText(new ApiError(502, 'The Gemini quota was exceeded'))).toContain('cuota');
  const limited = (seconds: number) =>
    errorText(new ApiError(429, `Rate limit reached. Try again in ${seconds} seconds`));
  expect(limited(20)).toContain('en 20 segundos');
  expect(limited(600)).toContain('en 10 minutos');
  expect(limited(40_000)).toContain('en 12 horas');
  expect(errorText(new ApiError(500, 'Mongo exploded'))).toBe('Algo salió mal. Probá de nuevo.');
});

it('formats sizes', () => {
  expect(formatSize(900)).toBe('900 B');
  expect(formatSize(1.5 * 1024 * 1024)).toBe('1,5 MB');
});
