import { getToken } from './auth';
import { config } from './config';
import { ApiError } from './errors';

export type DocumentStatus = 'UPLOADING' | 'PROCESSING' | 'READY' | 'FAILED';

export interface Doc {
  id: string;
  title: string;
  description: string;
  fileName: string;
  mimeType: string;
  size: number;
  status: DocumentStatus;
  tags: string[];
  processingError?: string | null;
  textLength?: number | null;
  pageCount?: number | null;
  createdAt: string;
}

export interface DocumentStats {
  total: number;
  ready: number;
  pending: number;
  failed: number;
}

export interface AdminMetrics {
  users: number;
  documents: DocumentStats;
  storedBytes: number;
  conversations: number;
  questionsLastWeek: number;
}

export interface Operation {
  name: string;
  count: number;
  errorCount: number;
  averageMs: number;
  maxMs: number;
  inputTokens: number;
  outputTokens: number;
  chunks: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'USER';
  documents: number;
  storedBytes: number;
}

export interface AdminDocument {
  id: string;
  title: string;
  status: DocumentStatus;
  size: number;
  ownerName: string | null;
  createdAt: string;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
}

export interface Conversation {
  id: string;
  title: string;
  documentIds: string[];
  updatedAt: string;
}

export interface Source {
  documentId: string;
  documentTitle: string;
  /** Null if the source is the whole document */
  chunkId: string | null;
  pageNumber: number | null;
  content: string;
  relevance: number | null;
}

export interface Message {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  sources: Source[];
  createdAt: string;
}

export interface MessagesPage {
  data: Message[];
  hasMore: boolean;
}

export interface ChatRequest {
  message: string;
  conversationId?: string;
  documentIds?: string[];
  mode: 'RAG' | 'AGENT';
}

export interface ChatReply {
  conversation: Conversation;
  userMessage: Message;
  assistantMessage: Message;
}

async function request<T>(method: string, path: string, body?: object): Promise<T> {
  const token = await getToken();
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${config.apiUrl}/api/v1/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: isForm ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, '');
  }
  const text = await response.text();
  if (!response.ok) {
    throw new ApiError(response.status, readMessage(text));
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

function readMessage(text: string): string {
  try {
    const { message } = JSON.parse(text) as { message?: string | string[] };
    return Array.isArray(message) ? message.join('. ') : (message ?? '');
  } catch {
    return '';
  }
}

export interface DocumentFilters {
  search?: string;
  status?: DocumentStatus | '';
  page?: number;
  limit?: number;
}

export const api = {
  listDocuments: (filters: DocumentFilters) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(filters)) {
      if (value) query.set(name, String(value));
    }
    return request<Page<Doc>>('GET', `documents?${query}`);
  },
  getStats: () => request<DocumentStats>('GET', 'documents/stats'),
  searchFragments: (query: string) =>
    request<Source[]>('POST', 'documents/search', { query, limit: 10 }),
  getDocument: (id: string) => request<Doc>('GET', `documents/${id}`),
  uploadDocument: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<Doc>('POST', 'documents', form);
  },
  updateDocument: (id: string, changes: { title: string; tags: string[] }) =>
    request<Doc>('PATCH', `documents/${id}`, changes),
  deleteDocument: (id: string) => request<unknown>('DELETE', `documents/${id}`),
  reprocessDocument: (id: string) => request<Doc>('POST', `documents/${id}/process`),
  summarizeDocument: (id: string) =>
    request<{ summary: string }>('POST', `documents/${id}/summarize`),

  getMetrics: () => request<AdminMetrics>('GET', 'admin/metrics'),
  getActivity: () => request<Operation[]>('GET', 'admin/activity?days=7'),
  listUsers: (page: number) => request<Page<AdminUser>>('GET', `admin/users?page=${page}`),
  listAllDocuments: (page: number, ownerId?: string) =>
    request<Page<AdminDocument>>(
      'GET',
      `admin/documents?page=${page}${ownerId ? `&ownerId=${ownerId}` : ''}`,
    ),

  sendMessage: (body: ChatRequest) => request<ChatReply>('POST', 'chat', body),
  listConversations: (page: number) =>
    request<Page<Conversation>>('GET', `conversations?limit=30&page=${page}`),
  getConversation: (id: string) => request<Conversation>('GET', `conversations/${id}`),
  getMessages: (id: string, before?: string) =>
    request<MessagesPage>(
      'GET',
      `conversations/${id}/messages?limit=30${before ? `&before=${before}` : ''}`,
    ),
  renameConversation: (id: string, title: string) =>
    request<Conversation>('PATCH', `conversations/${id}`, { title }),
  deleteConversation: (id: string) => request<void>('DELETE', `conversations/${id}`),
};
