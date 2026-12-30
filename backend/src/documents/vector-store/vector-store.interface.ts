export const VECTOR_STORE = Symbol('VECTOR_STORE');

export interface VectorQuery {
  embedding: number[];
  /** Only vectors of this same model are compared. */
  embeddingModel: string;
  /** Documents the user may read. The search never goes outside of them. */
  documentIds: string[];
  topK: number;
}

export interface VectorMatch {
  chunkId: string;
  documentId: string;
  content: string;
  pageNumber: number | null;
  /** Cosine similarity: 1 is the same direction, 0 is unrelated. */
  score: number;
}

/** Hides how vectors are searched, so it can change without touching the RAG code. */
export interface VectorStore {
  /** The most similar chunks, best first. */
  search(query: VectorQuery): Promise<VectorMatch[]>;
}
