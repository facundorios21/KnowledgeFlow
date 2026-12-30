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

/** Response of `POST /chat`. `answered` is false when the chunks lack the answer. */
export interface GroundedAnswer {
  answered: boolean;
  answer: string;
  citedChunkIds: string[];
}
