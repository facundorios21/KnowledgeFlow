export interface ProcessDocumentInput {
  documentId: string;
  fileName: string;
  mimeType: string;
  content: Buffer;
}

export interface ExtractedChunk {
  chunkIndex: number;
  content: string;
  charStart: number;
  charEnd: number;
  pageNumber: number | null;
}

/** Response of `POST /documents/process` in ai-service (app/models/documents.py). */
export interface ProcessedDocument {
  documentId: string;
  textLength: number;
  pageCount: number | null;
  /** Identifies the vectors that `/embeddings` returns now. */
  embeddingModel: string;
  chunks: ExtractedChunk[];
}

export type EmbeddingKind = 'document' | 'query';

/** Response of `POST /embeddings`. Vectors are only comparable within the same model. */
export interface EmbeddingsResult {
  model: string;
  embeddings: number[][];
}

export interface ContextChunk {
  chunkId: string;
  documentTitle: string;
  content: string;
}

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentToolCall {
  id: string;
  name: string;
  /** Written by the model: not to be trusted. */
  args: Record<string, unknown>;
}

/** One turn that already happened: what the model asked for, and what it got. */
export interface AgentStep {
  /** Exactly as they were received: Gemini signs them. */
  modelParts: object[];
  results: { id: string; name: string; response: object }[];
}

export interface AgentStepInput {
  message: string;
  history: HistoryMessage[];
  steps: AgentStep[];
  sourceCount: number;
  mustAnswer: boolean;
}

/** Response of `POST /agent/step`: tools to run, or the final answer. */
export interface AgentTurn {
  toolCalls: AgentToolCall[];
  modelParts: object[];
  answer: { answered: boolean; answer: string; citations: number[] } | null;
}

/** Response of `POST /chat`. `answered` is false when the chunks lack the answer. */
export interface GroundedAnswer {
  answered: boolean;
  answer: string;
  citedChunkIds: string[];
}
