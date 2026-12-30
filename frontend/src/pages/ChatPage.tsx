import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { api, type Conversation, type Message, type MessagesPage } from '../api';
import { ConfirmDelete, ErrorNote } from '../components';

const MAX_LENGTH = 4000;
const AGENT_KEY = 'knowledgeflow.agent';

export function ChatPage() {
  const { id } = useParams();
  return (
    <div className="chat">
      <Conversations current={id} />
      {/* The key starts from zero in every conversation: draft, error and scroll included */}
      <Thread key={id ?? 'new'} id={id} />
    </div>
  );
}

function Conversations({ current }: { current?: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState<Conversation>();
  const conversations = useInfiniteQuery({
    queryKey: ['conversations'],
    queryFn: ({ pageParam }) => api.listConversations(pageParam),
    initialPageParam: 1,
    getNextPageParam: ({ page, totalPages }) => (page < totalPages ? page + 1 : undefined),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteConversation(id),
    onSuccess: (_, id) => {
      setDeleting(undefined);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (id === current) void navigate('/chat');
    },
  });
  // Changes in the order while loading pages can repeat one
  const all = [
    ...new Map(
      conversations.data?.pages.flatMap(({ data }) => data).map((item) => [item.id, item]),
    ).values(),
  ];

  return (
    <aside className="history">
      <Link to="/chat" className="button">
        Nueva conversación
      </Link>
      <ErrorNote error={conversations.error} />
      <ul aria-label="Conversaciones">
        {all.map((conversation) => (
          <li key={conversation.id} className={conversation.id === current ? 'on' : undefined}>
            <Link
              to={`/chat/${conversation.id}`}
              aria-current={conversation.id === current ? 'page' : undefined}
            >
              {conversation.title}
            </Link>
            <button
              className="quiet"
              aria-label={`Borrar la conversación ${conversation.title}`}
              onClick={() => setDeleting(conversation)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {conversations.hasNextPage && (
        <button className="quiet" onClick={() => void conversations.fetchNextPage()}>
          Ver más
        </button>
      )}
      {deleting && (
        <ConfirmDelete
          title={`¿Borrar "${deleting.title}"?`}
          busy={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(deleting.id)}
          onClose={() => {
            setDeleting(undefined);
            remove.reset();
          }}
        >
          Se borran todos sus mensajes. No se puede deshacer.
        </ConfirmDelete>
      )}
    </aside>
  );
}

function Thread({ id }: { id?: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const preselected = params.get('doc');
  const [scope, setScope] = useState<string[]>(preselected ? [preselected] : []);
  const [draft, setDraft] = useState('');
  const [agent, setAgent] = useState(() => localStorage.getItem(AGENT_KEY) === 'on');
  const end = useRef<HTMLDivElement>(null);

  const conversation = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api.getConversation(id!),
    enabled: Boolean(id),
  });
  const messages = useInfiniteQuery({
    queryKey: ['messages', id],
    queryFn: ({ pageParam }) => api.getMessages(id!, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ data, hasMore }) => (hasMore ? data[0]?.id : undefined),
    enabled: Boolean(id),
  });

  const send = useMutation({
    mutationFn: (message: string) =>
      api.sendMessage({
        message,
        mode: agent ? 'AGENT' : 'RAG',
        ...(id ? { conversationId: id } : { documentIds: scope }),
      }),
    onSuccess: (reply) => {
      const added = [reply.userMessage, reply.assistantMessage];
      queryClient.setQueryData<InfiniteData<MessagesPage, string | undefined>>(
        ['messages', reply.conversation.id],
        (old) =>
          old
            ? {
                ...old,
                pages: old.pages.map((page, index) =>
                  index === 0 ? { ...page, data: [...page.data, ...added] } : page,
                ),
              }
            : { pages: [{ data: added, hasMore: false }], pageParams: [undefined] },
      );
      queryClient.setQueryData(['conversation', reply.conversation.id], reply.conversation);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (!id) void navigate(`/chat/${reply.conversation.id}`, { replace: true });
    },
    // Nothing was stored, so the message goes back to the box to be sent again
    onError: (_, message) => setDraft((current) => current || message),
  });

  // The first page is the most recent one
  const shown = [...(messages.data?.pages ?? [])].reverse().flatMap(({ data }) => data);
  const lastId = shown.at(-1)?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [lastId, send.isPending]);

  const submit = () => {
    const message = draft.trim();
    if (!message || send.isPending) return;
    setDraft('');
    send.mutate(message);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const limited = conversation.data?.documentIds.length ?? 0;
  return (
    <main className="thread">
      <div className="messages">
        {!id && !send.isPending && (
          <div className="start">
            <h1>¿Qué querés saber?</h1>
            <p>La respuesta sale solo de tus documentos y muestra los fragmentos que la respaldan.</p>
            <ScopePicker value={scope} onChange={setScope} />
          </div>
        )}
        {limited > 0 && (
          <p className="muted">
            Esta conversación usa {limited === 1 ? 'un solo documento' : `${limited} documentos`}.
          </p>
        )}
        <ErrorNote error={conversation.error ?? messages.error} />
        {messages.hasNextPage && (
          <button
            className="quiet"
            disabled={messages.isFetchingNextPage}
            onClick={() => void messages.fetchNextPage()}
          >
            Ver mensajes anteriores
          </button>
        )}
        {shown.map((message) => (
          <MessageItem key={message.id} message={message} />
        ))}
        {send.isPending && (
          <>
            <p className="bubble">{send.variables}</p>
            <Progress />
          </>
        )}
        <ErrorNote error={send.error} />
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={onSubmit}>
        <textarea
          aria-label="Tu pregunta"
          placeholder={id ? 'Seguí preguntando' : 'Escribí tu pregunta'}
          rows={2}
          maxLength={MAX_LENGTH}
          value={draft}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button className="primary" disabled={!draft.trim() || send.isPending}>
          Enviar
        </button>
        <label className="agent">
          <input
            type="checkbox"
            checked={agent}
            onChange={(event) => {
              setAgent(event.target.checked);
              localStorage.setItem(AGENT_KEY, event.target.checked ? 'on' : 'off');
            }}
          />
          Modo agente: busca en varios pasos, lista y resume documentos. Tarda más.
        </label>
      </form>
    </main>
  );
}

function Progress() {
  const [searching, setSearching] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setSearching(false), 1200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="progress" role="status">
      {searching ? 'Buscando información…' : 'Analizando documentos…'}
    </p>
  );
}

export function MessageItem({ message }: { message: Message }) {
  if (message.role === 'USER') return <p className="bubble">{message.content}</p>;
  if (message.sources.length === 0) {
    // The backend never returns an answer without sources
    return (
      <div className="reply unknown">
        <strong>Sin información suficiente</strong>
        <p>{message.content}</p>
      </div>
    );
  }
  return (
    <div className="reply">
      <p>{message.content}</p>
      <details className="sources">
        <summary>
          {message.sources.length === 1 ? '1 fuente' : `${message.sources.length} fuentes`}
        </summary>
        {message.sources.map((source, index) => (
          <blockquote key={index}>
            {source.content}
            <footer>
              <Link to={`/documentos/${source.documentId}`}>{source.documentTitle}</Link>
              {source.pageNumber ? `, página ${source.pageNumber}` : ''}
            </footer>
          </blockquote>
        ))}
      </details>
    </div>
  );
}

function ScopePicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const documents = useQuery({
    queryKey: ['documents', 'ready'],
    // The API accepts up to 50 documents per conversation
    queryFn: () => api.listDocuments({ status: 'READY', limit: 50 }),
  });
  if (documents.error) return <ErrorNote error={documents.error} />;
  if (!documents.data) return null;
  const docs = documents.data.data;
  if (docs.length === 0) {
    return (
      <p className="empty">
        No hay documentos listos. <Link to="/documentos">Subí el primero</Link> para empezar.
      </p>
    );
  }
  return (
    <fieldset className="scope">
      <legend>
        {value.length === 0 ? 'Se usan todos tus documentos. Elegí algunos para limitarla:' : 'Usar solo:'}
      </legend>
      {docs.map((doc) => (
        <label key={doc.id}>
          <input
            type="checkbox"
            checked={value.includes(doc.id)}
            onChange={(event) =>
              onChange(
                event.target.checked ? [...value, doc.id] : value.filter((id) => id !== doc.id),
              )
            }
          />
          {doc.title}
        </label>
      ))}
    </fieldset>
  );
}
